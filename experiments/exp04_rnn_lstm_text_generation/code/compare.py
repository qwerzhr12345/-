# -*- coding: utf-8 -*-
"""汇总实验四三组运行的训练曲线，生成对比图（读取各组结果文件）。"""
import argparse
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt


GROUPS = [("l4_rnn24", "RNN, seq=24"), ("l4_lstm24", "LSTM, seq=24"), ("l4_lstm48", "LSTM, seq=48")]


def read(results, name):
    with (results / name / "history.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    return ([int(r["epoch"]) for r in rows],
            [float(r["train_loss"]) for r in rows],
            [float(r["val_loss"]) for r in rows],
            [float(r["val_accuracy"]) for r in rows])


def main(results):
    fig, axes = plt.subplots(1, 2, figsize=(8.6, 3.55))
    for name, label in GROUPS:
        epoch, train, val, acc = read(results, name)
        line, = axes[0].plot(epoch, val, marker="o", ms=3, label=f"{label} val")
        axes[0].plot(epoch, train, color=line.get_color(), ls="--", lw=1, label=f"{label} train")
        axes[1].plot(epoch, acc, marker="o", ms=3, label=label)
    axes[0].set(xlabel="Epoch", ylabel="cross entropy", title="(a) loss")
    axes[1].set(xlabel="Epoch", ylabel="character accuracy", title="(b) accuracy")
    for ax in axes:
        ax.grid(alpha=0.25)
        ax.legend(fontsize=8.5)
    fig.tight_layout()
    fig.savefig(results / "train_compare.png", dpi=220)
    plt.close(fig)


def sample_stats(results):
    """分析课程默认语料和三条续写。以换行为字符，保留原标点。"""
    import json
    import re
    lines = Path(__file__).with_name("corpus.txt").read_text(encoding="utf-8").splitlines(True)
    train = "".join(lines[:int(0.7 * len(lines))])
    rows = []
    for name, _ in GROUPS:
        group = results / name
        config = json.loads((group / "config.json").read_text(encoding="utf-8"))
        text = (group / "generated.txt").read_text(encoding="utf-8")
        chunks = re.split(r"(?:^|\n\n)样例 [123]，采样 seed=(\d+)\n", text)
        if len(chunks) != 7:
            raise ValueError(f"无法识别 {name} 的三条样例")
        for seed, sample in zip(chunks[1::2], chunks[2::2]):
            continuation = sample.removeprefix(config["prompt"])
            spans = [continuation[i:i+8] for i in range(len(continuation)-7)]
            rows.append([name, seed, len(continuation), len(spans),
                         sum(span in train for span in spans),
                         sum(a == b for a, b in zip(continuation, continuation[1:]))])
    with (results / "sample_stats.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["group", "seed", "length", "spans_8", "seen_in_train", "equal_neighbors"])
        writer.writerows(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, default=Path(__file__).resolve().parents[1] / "results",
                        help="各组运行目录的父目录，也用于保存汇总图")
    results = parser.parse_args().results
    main(results)
    sample_stats(results)
