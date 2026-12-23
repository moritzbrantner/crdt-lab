//! Deterministic cost evidence for the sequence algorithms.
//!
//! Every value is a count or a serialized size, never a time, so the output is
//! identical on every machine. `scripts/performance.sh` compares it with the
//! committed results.

use crdt_lab::{ItemId, MovableListReplica, ReplicaId, RgaReplica};
use serde::Serialize;

const SIZES: [usize; 5] = [64, 128, 256, 512, 1024];

#[derive(Serialize)]
struct Workload {
    id: &'static str,
    seed: Option<u64>,
    results: Vec<Row>,
}

#[derive(Serialize)]
struct Row {
    algorithm: &'static str,
    edits: usize,
    /// Useful work: items the reader finally sees.
    visible_items: usize,
    /// Bytes sent to one other replica as JSON.
    operation_bytes: usize,
    /// Ordering data kept per replica: position digits, or RGA nodes with tombstones.
    order_entries: usize,
}

/// One list edit that both algorithms support.
enum Edit {
    Insert { index: usize, item: String },
    Delete { item: String },
}

fn append(edits: usize) -> Vec<Edit> {
    (0..edits)
        .map(|index| Edit::Insert {
            index,
            item: format!("i{index}"),
        })
        .collect()
}

/// Inserts anywhere and deletes a random item in one of every three edits.
fn mixed(edits: usize, mut seed: u64) -> Vec<Edit> {
    let mut next = move |bound: usize| {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        usize::try_from(seed % bound as u64).expect("bounded by usize")
    };
    let mut items: Vec<String> = Vec::new();
    (0..edits)
        .map(|edit| {
            if !items.is_empty() && next(3) == 0 {
                Edit::Delete {
                    item: items.remove(next(items.len())),
                }
            } else {
                let index = next(items.len() + 1);
                let item = format!("i{edit}");
                items.insert(index, item.clone());
                Edit::Insert { index, item }
            }
        })
        .collect()
}

fn bytes(operation: &impl Serialize) -> usize {
    serde_json::to_vec(operation)
        .expect("operations serialize")
        .len()
}

fn movable_list(edits: &[Edit]) -> Row {
    let mut author = MovableListReplica::new(ReplicaId::new("a"));
    let mut reader = MovableListReplica::new(ReplicaId::new("b"));
    let mut operation_bytes = 0;
    for edit in edits {
        let operation = match edit {
            Edit::Insert { index, item } => author.insert_at(*index, ItemId::new(item), "x"),
            Edit::Delete { item } => author.delete(&ItemId::new(item)),
        }
        .expect("valid edit");
        operation_bytes += bytes(&operation);
        reader.apply(&operation);
    }
    assert!(author.equivalent_crdt_state(&reader));
    let items = reader.visible_items();
    Row {
        algorithm: "movable-list",
        edits: edits.len(),
        visible_items: items.len(),
        operation_bytes,
        order_entries: items.iter().map(|item| item.position.digits().len()).sum(),
    }
}

fn rga(edits: &[Edit]) -> Row {
    let mut author = RgaReplica::new(ReplicaId::new("a"));
    let mut reader = RgaReplica::new(ReplicaId::new("b"));
    let mut operation_bytes = 0;
    for edit in edits {
        let operation = match edit {
            Edit::Insert { index, item } => author.insert_at(*index, ItemId::new(item), "x"),
            Edit::Delete { item } => author.delete(&ItemId::new(item)),
        }
        .expect("valid edit");
        operation_bytes += bytes(&operation);
        reader.apply(&operation);
    }
    assert!(author.equivalent_crdt_state(&reader));
    let snapshot = reader.snapshot();
    Row {
        algorithm: "rga",
        edits: edits.len(),
        visible_items: snapshot.items.len(),
        operation_bytes,
        order_entries: snapshot.nodes.len(),
    }
}

fn workload(id: &'static str, seed: Option<u64>, edits: impl Fn(usize) -> Vec<Edit>) -> Workload {
    let results = SIZES
        .iter()
        .flat_map(|&size| {
            let edits = edits(size);
            let rows = [movable_list(&edits), rga(&edits)];
            assert_eq!(rows[0].visible_items, rows[1].visible_items);
            rows
        })
        .collect();
    Workload { id, seed, results }
}

fn main() {
    const SEED: u64 = 0x5EED;
    let workloads = [
        workload("append", None, append),
        workload("mixed", Some(SEED), |edits| mixed(edits, SEED)),
    ];
    println!(
        "{}",
        serde_json::to_string_pretty(&workloads).expect("results serialize")
    );
}
