"""从本机正式测试集中按索引取出各类误判的前四例，绘图时核对真实标签。"""
import argparse
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from torchvision import datasets


def draw(results, data_root, dataset, name, pairs):
    test = dataset(data_root, train=False, download=False)
    with (results / f"l3_{name}" / "predictions.csv").open(encoding="utf-8-sig") as f:
        rows = [(int(r["index"]), int(r["true"]), int(r["predicted"]))
                for r in csv.DictReader(f)]
    if len(test) != len(rows) or any(test.targets[i] != y for i, y, _ in rows):
        raise ValueError("请使用与正式预测对应的完整测试集")
    fig, axes = plt.subplots(1, 8, figsize=(8.6, 1.45))
    for j, (y, p) in enumerate(pairs):
        ids = [i for i, truth, pred in rows if (truth, pred) == (y, p)]
        for ax, i in zip(axes[4*j:4*j+4], ids[:4]):
            ax.imshow(test[i][0], cmap="gray", interpolation="nearest")
            ax.set_xlabel(f"#{i}", fontsize=10, labelpad=3)
        for ax in axes[4*j:4*j+4]:
            ax.set(xticks=[], yticks=[])
            for spine in ax.spines.values():
                spine.set_visible(False)
    fig.tight_layout(pad=0.15, w_pad=0.3)
    fig.savefig(results / f"{name}_examples.png", dpi=220)
    plt.close(fig)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, default=Path("results"))
    parser.add_argument("--data-root", type=Path, default=Path("data"))
    args = parser.parse_args()
    draw(args.results, args.data_root, datasets.MNIST, "mnist", [(7, 9), (7, 2)])
    draw(args.results, args.data_root, datasets.CIFAR10, "cifar", [(1, 9), (3, 5)])
