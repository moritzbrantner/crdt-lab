//! Property tests for the two claims every sequence algorithm here must keep:
//! local edits behave like a plain list, and replicas that saw the same
//! operations agree whatever the order and repetition of delivery.

use crdt_lab::{ItemId, MovableListReplica, Operation, ReplicaId, RgaOperation, RgaReplica};
use proptest::prelude::*;

const REPLICAS: usize = 3;

#[derive(Clone, Debug)]
enum Edit {
    Insert(usize),
    Move(usize, usize),
    Delete(usize),
}

fn edit() -> impl Strategy<Value = Edit> {
    prop_oneof![
        3 => any::<prop::sample::Index>().prop_map(|at| Edit::Insert(at.index(1 << 16))),
        2 => (0_usize..1 << 16, 0_usize..1 << 16).prop_map(|(from, to)| Edit::Move(from, to)),
        1 => (0_usize..1 << 16).prop_map(Edit::Delete),
    ]
}

/// Edits with the replica that makes them, and whether that replica then syncs.
fn history() -> impl Strategy<Value = Vec<(usize, Edit, bool)>> {
    prop::collection::vec((0..REPLICAS, edit(), prop::bool::weighted(0.2)), 1..60)
}

/// The oracle: ordinary list semantics, sharing no code with the algorithms.
fn edit_list(list: &mut Vec<String>, edit: &Edit, fresh: &str) -> Option<ListEdit> {
    match *edit {
        Edit::Insert(at) => {
            let at = at % (list.len() + 1);
            list.insert(at, fresh.to_owned());
            Some(ListEdit::Insert(at))
        }
        Edit::Move(..) | Edit::Delete(_) if list.is_empty() => None,
        Edit::Move(from, to) => {
            let item = list.remove(from % list.len());
            let to = to % (list.len() + 1);
            list.insert(to, item.clone());
            Some(ListEdit::Move(item, to))
        }
        Edit::Delete(at) => Some(ListEdit::Delete(list.remove(at % list.len()))),
    }
}

enum ListEdit {
    Insert(usize),
    Move(String, usize),
    Delete(String),
}

fn movable_order(replica: &MovableListReplica) -> Vec<String> {
    let items = replica.visible_items();
    items
        .iter()
        .map(|item| item.id.as_str().to_owned())
        .collect()
}

fn has_shared_position(replica: &MovableListReplica) -> bool {
    let items = replica.visible_items();
    items
        .windows(2)
        .any(|pair| pair[0].position == pair[1].position)
}

fn rga_order(replica: &RgaReplica) -> Vec<String> {
    let items = replica.visible_items();
    items
        .iter()
        .map(|item| item.id.as_str().to_owned())
        .collect()
}

fn apply_movable(replica: &mut MovableListReplica, edit: ListEdit, fresh: &str) -> Operation {
    match edit {
        ListEdit::Insert(at) => replica.insert_at(at, ItemId::new(fresh), fresh),
        ListEdit::Move(item, to) => replica.move_to_index(&ItemId::new(item), to),
        ListEdit::Delete(item) => replica.delete(&ItemId::new(item)),
    }
    .expect("the oracle only produces valid edits")
}

fn movable_replicas() -> Vec<MovableListReplica> {
    (0..REPLICAS)
        .map(|index| MovableListReplica::new(ReplicaId::new(format!("r{index}"))))
        .collect()
}

fn rga_replicas() -> Vec<RgaReplica> {
    (0..REPLICAS)
        .map(|index| RgaReplica::new(ReplicaId::new(format!("r{index}"))))
        .collect()
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 256, ..ProptestConfig::default() })]

    #[test]
    fn local_movable_list_edits_match_a_plain_list(edits in prop::collection::vec(edit(), 1..120)) {
        let mut replica = MovableListReplica::new(ReplicaId::new("a"));
        let mut list = Vec::new();
        for (index, edit) in edits.iter().enumerate() {
            let fresh = format!("i{index}");
            if let Some(edit) = edit_list(&mut list, edit, &fresh) {
                apply_movable(&mut replica, edit, &fresh);
            }
            prop_assert_eq!(&movable_order(&replica), &list, "after edit {}", index);
        }
    }

    #[test]
    fn local_rga_edits_match_a_plain_list(edits in prop::collection::vec(edit(), 1..120)) {
        let mut replica = RgaReplica::new(ReplicaId::new("a"));
        let mut list = Vec::new();
        for (index, edit) in edits.iter().enumerate() {
            if matches!(edit, Edit::Move(..)) {
                continue;
            }
            let fresh = format!("i{index}");
            match edit_list(&mut list, edit, &fresh) {
                Some(ListEdit::Insert(at)) => {
                    replica.insert_at(at, ItemId::new(&*fresh), &*fresh).expect("valid insert");
                }
                Some(ListEdit::Delete(item)) => {
                    replica.delete(&ItemId::new(item)).expect("valid delete");
                }
                Some(ListEdit::Move(..)) | None => {}
            }
            prop_assert_eq!(&rga_order(&replica), &list, "after edit {}", index);
        }
        prop_assert!(replica.invariant_violations().is_empty());
    }

    #[test]
    fn movable_lists_agree_after_any_delivery(
        history in history(),
        shuffles in prop::collection::vec(any::<u64>(), REPLICAS),
    ) {
        let mut replicas = movable_replicas();
        let mut operations: Vec<Operation> = Vec::new();
        for (index, (author, edit, sync)) in history.iter().enumerate() {
            let fresh = format!("i{index}");
            let mut seen = movable_order(&replicas[*author]);
            if let Some(edit) = edit_list(&mut seen, edit, &fresh) {
                operations.push(apply_movable(&mut replicas[*author], edit, &fresh));
                // Documented limitation: nothing fits between items that share a position.
                if !has_shared_position(&replicas[*author]) {
                    prop_assert_eq!(&movable_order(&replicas[*author]), &seen, "after merged edit {}", index);
                }
            }
            if *sync {
                for operation in &operations {
                    replicas[*author].apply(operation);
                }
            }
        }
        for (replica, seed) in replicas.iter_mut().zip(&shuffles) {
            for operation in scrambled(&operations, *seed) {
                replica.apply(&operation);
            }
        }
        for other in &replicas[1..] {
            prop_assert!(replicas[0].equivalent_crdt_state(other));
            prop_assert_eq!(movable_order(&replicas[0]), movable_order(other));
        }
        let mut unique = movable_order(&replicas[0]);
        unique.sort();
        unique.dedup();
        prop_assert_eq!(unique.len(), replicas[0].visible_items().len());
    }

    #[test]
    fn rga_replicas_agree_after_any_delivery(
        history in history(),
        shuffles in prop::collection::vec(any::<u64>(), REPLICAS),
    ) {
        let mut replicas = rga_replicas();
        let mut operations: Vec<RgaOperation> = Vec::new();
        for (index, (author, edit, sync)) in history.iter().enumerate() {
            if matches!(edit, Edit::Move(..)) {
                continue;
            }
            let fresh = format!("i{index}");
            let mut seen = rga_order(&replicas[*author]);
            match edit_list(&mut seen, edit, &fresh) {
                Some(ListEdit::Insert(at)) => operations.push(
                    replicas[*author].insert_at(at, ItemId::new(&*fresh), &*fresh).expect("valid insert"),
                ),
                Some(ListEdit::Delete(item)) => {
                    operations.push(replicas[*author].delete(&ItemId::new(item)).expect("valid delete"));
                }
                Some(ListEdit::Move(..)) | None => {}
            }
            prop_assert_eq!(&rga_order(&replicas[*author]), &seen, "after merged edit {}", index);
            if *sync {
                for operation in &operations {
                    replicas[*author].apply(operation);
                }
            }
        }
        for (replica, seed) in replicas.iter_mut().zip(&shuffles) {
            for operation in scrambled(&operations, *seed) {
                replica.apply(&operation);
            }
            prop_assert!(replica.invariant_violations().is_empty());
        }
        for other in &replicas[1..] {
            prop_assert!(replicas[0].equivalent_crdt_state(other));
            prop_assert_eq!(rga_order(&replicas[0]), rga_order(other));
        }
    }
}

/// Every operation at least once, about half of them twice, in a seeded order.
fn scrambled<T: Clone>(operations: &[T], mut seed: u64) -> Vec<T> {
    let mut next = move || {
        seed = seed.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut value = seed;
        value = (value ^ (value >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        value = (value ^ (value >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        value ^ (value >> 31)
    };
    let mut result = operations.to_vec();
    result.extend(operations.iter().filter(|_| next() & 1 == 0).cloned());
    for index in (1..result.len()).rev() {
        let other = usize::try_from(next() % (index as u64 + 1)).expect("small index");
        result.swap(index, other);
    }
    result
}

#[test]
fn an_insert_between_concurrent_inserts_misses_only_in_the_baseline() {
    let id = ItemId::new;
    let mut lists = movable_replicas();
    let first = lists[0].insert_at(0, id("a"), "a").expect("insert");
    let second = lists[1].insert_at(0, id("b"), "b").expect("insert");
    lists[0].apply(&second);
    lists[1].apply(&first);
    lists[0]
        .insert_at(1, id("middle"), "middle")
        .expect("insert");
    assert_eq!(movable_order(&lists[0]), ["a", "b", "middle"]);

    let mut sequences = rga_replicas();
    let first = sequences[0].insert_at(0, id("a"), "a").expect("insert");
    let second = sequences[1].insert_at(0, id("b"), "b").expect("insert");
    sequences[0].apply(&second);
    sequences[1].apply(&first);
    sequences[0]
        .insert_at(1, id("middle"), "middle")
        .expect("insert");
    assert_eq!(rga_order(&sequences[0]), ["b", "middle", "a"]);
}
