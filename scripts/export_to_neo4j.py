from __future__ import annotations

import os
import sys
from collections import defaultdict

import relate

PATH = os.getenv("RELATE_PATH", "data/graph.rl")
BIG = 1_000_000
BATCH = 500


def read_all(path: str):
    conn = relate.connect(path)
    try:
        nodes = [
            r.data()
            for r in conn.execute(
                "MATCH (n) RETURN id(n) AS rid, labels(n) AS labels, properties(n) AS props"
            ).fetchmany(BIG)
        ]
        rels = [
            r.data()
            for r in conn.execute(
                "MATCH (a)-[r]->(b) RETURN id(a) AS a, type(r) AS t, "
                "properties(r) AS props, id(b) AS b"
            ).fetchmany(BIG)
        ]
    finally:
        conn.close()
    return nodes, rels


def chunks(rows: list, size: int):
    for i in range(0, len(rows), size):
        yield rows[i : i + size]


def main() -> int:
    nodes, rels = read_all(PATH)
    by_labels: dict[tuple, list] = defaultdict(list)
    for n in nodes:
        by_labels[tuple(sorted(n["labels"]))].append({"rid": n["rid"], "props": n["props"]})
    by_type: dict[str, list] = defaultdict(list)
    for r in rels:
        by_type[r["t"]].append({"a": r["a"], "b": r["b"], "props": r["props"] or {}})
    print(f"Read {len(nodes)} nodes and {len(rels)} relationships from {PATH}")
    if "--dry-run" in sys.argv:
        print("Dry run: nothing written.")
        return 0

    password = os.getenv("NEO4J_PASSWORD")
    if not password:
        print("Set NEO4J_PASSWORD (the password of your local Neo4j).")
        return 1
    from neo4j import GraphDatabase

    uri = os.getenv("NEO4J_URI", "bolt://localhost:7687")
    if "localhost" not in uri and "127.0.0.1" not in uri:
        print("Refusing: this script only writes to a local Neo4j.")
        return 1
    driver = GraphDatabase.driver(uri, auth=(os.getenv("NEO4J_USER", "neo4j"), password))
    with driver, driver.session() as s:
        s.run("CREATE INDEX relate_rid IF NOT EXISTS FOR (n:RelateNode) ON (n._rid)")
        for labels, rows in by_labels.items():
            label_text = ":".join(["RelateNode", *labels])
            for batch in chunks(rows, BATCH):
                s.run(
                    f"UNWIND $rows AS row MERGE (n:RelateNode {{_rid: row.rid}}) "
                    f"SET n:{label_text} "
                    f"SET n += row.props",
                    rows=batch,
                )
        for rel_type, rows in by_type.items():
            for batch in chunks(rows, BATCH):
                s.run(
                    "UNWIND $rows AS row "
                    "MATCH (a:RelateNode {_rid: row.a}), (b:RelateNode {_rid: row.b}) "
                    f"MERGE (a)-[r:`{rel_type}`]->(b) SET r += row.props",
                    rows=batch,
                )
        n = s.run("MATCH (n) RETURN count(n) AS c").single()["c"]
        r = s.run("MATCH ()-[r]->() RETURN count(r) AS c").single()["c"]
    print(f"Neo4j now holds {n} nodes and {r} relationships. Open http://localhost:7474")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())