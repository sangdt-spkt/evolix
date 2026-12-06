//! Commit graph lanes. Input must be in an order where children come before
//! parents (git log's default, `--date-order`, `--topo-order`).

use crate::model::GraphRow;

/// Lane state carried from row to row: which commit each column waits for.
#[derive(Debug, Default)]
pub struct Lanes {
    cols: Vec<Option<String>>,
}

impl Lanes {
    /// Place one commit and return how to draw its row.
    pub fn row(&mut self, oid: &str, parents: &[String]) -> GraphRow {
        let waiting: Vec<usize> = self.find_all(oid);
        // The commit's column: the leftmost lane waiting for it, or a free one (branch tip).
        let col = match waiting.first() {
            Some(&c) => c,
            None => self.free(),
        };

        // Top half: every active lane continues down; lanes waiting for this commit converge on it.
        let mut top = Vec::new();
        for (c, slot) in self.cols.iter().enumerate() {
            if slot.is_some() {
                top.push((
                    c as u16,
                    if waiting.contains(&c) {
                        col as u16
                    } else {
                        c as u16
                    },
                ));
            }
        }
        for &c in &waiting {
            self.cols[c] = None;
        }

        // Lanes passing through this row untouched (snapshot before parents are placed).
        let through: Vec<usize> = (0..self.cols.len())
            .filter(|&c| self.cols[c].is_some())
            .collect();

        // Bottom half: first parent continues in this column (or joins a lane
        // already waiting for it); other parents join or open lanes.
        let mut targets = Vec::new();
        for (i, p) in parents.iter().enumerate() {
            let target = match self.find(p) {
                Some(c) => c,
                None => {
                    let c = if i == 0 { col } else { self.free() };
                    self.cols[c] = Some(p.clone());
                    c
                }
            };
            if !targets.contains(&target) {
                targets.push(target);
            }
        }
        let mut bottom: Vec<(u16, u16)> = through.iter().map(|&c| (c as u16, c as u16)).collect();
        bottom.extend(targets.iter().map(|&t| (col as u16, t as u16)));
        self.trim();

        GraphRow {
            col: col as u16,
            top,
            bottom,
            merge: parents.len() > 1,
        }
    }

    fn find(&self, oid: &str) -> Option<usize> {
        self.cols.iter().position(|s| s.as_deref() == Some(oid))
    }

    fn find_all(&self, oid: &str) -> Vec<usize> {
        self.cols
            .iter()
            .enumerate()
            .filter(|(_, s)| s.as_deref() == Some(oid))
            .map(|(i, _)| i)
            .collect()
    }

    /// Leftmost empty column (reused so the graph stays narrow).
    fn free(&mut self) -> usize {
        match self.cols.iter().position(Option::is_none) {
            Some(c) => c,
            None => {
                self.cols.push(None);
                self.cols.len() - 1
            }
        }
    }

    fn trim(&mut self) {
        while matches!(self.cols.last(), Some(None)) {
            self.cols.pop();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(xs: &[&str]) -> Vec<String> {
        xs.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn linear_history_stays_in_one_column() {
        let mut l = Lanes::default();
        let a = l.row("c3", &p(&["c2"]));
        let b = l.row("c2", &p(&["c1"]));
        let c = l.row("c1", &[]);
        assert_eq!((a.col, b.col, c.col), (0, 0, 0));
        assert_eq!(a.top, []);
        assert_eq!(b.top, [(0, 0)]);
        assert_eq!(c.bottom, []);
    }

    #[test]
    fn merge_opens_and_closes_a_lane() {
        // m merges b into a; both a and b have parent base.
        let mut l = Lanes::default();
        let m = l.row("m", &p(&["a", "b"]));
        assert!(m.merge);
        assert_eq!(m.bottom, [(0, 0), (0, 1)]);
        let a = l.row("a", &p(&["base"]));
        assert_eq!(
            (a.col, a.top.clone(), a.bottom.clone()),
            (0, vec![(0, 0), (1, 1)], vec![(1, 1), (0, 0)])
        );
        let b = l.row("b", &p(&["base"]));
        // b's first parent is already awaited in column 0: b joins it.
        assert_eq!((b.col, b.bottom.clone()), (1, vec![(0, 0), (1, 0)]));
        let base = l.row("base", &[]);
        assert_eq!((base.col, base.top), (0, vec![(0, 0)]));
    }

    #[test]
    fn second_branch_tip_gets_new_column() {
        let mut l = Lanes::default();
        l.row("x", &p(&["y"]));
        let other = l.row("tip", &p(&["z"]));
        assert_eq!(other.col, 1);
    }
}
