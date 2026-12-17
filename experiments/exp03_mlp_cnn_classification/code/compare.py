# -*- coding: utf-8 -*-
"""汇总实验三各组的训练曲线，生成对比图（读取各组结果文件）。"""
import argparse
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt


def read(results, name):
    with (results / name / "history.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    return ([int(r["epoch"]) for r in rows],
            [float(r["train_loss"]) for r in rows],
            [float(r["val_loss"]) for r in rows],
            [float(r["val_accuracy"]) for r in rows])


def iris_compare(results):
    fig, axes = plt.subplots(1, 2, figsize=(8.6, 3.55))
    for name, label in (("l3_iris16", "hidden=16"), ("l3_iris32", "hidden=32")):
        epoch, train, val, acc = read(results, name)
        line, = axes[0].plot(epoch, val, label=f"{label} val")
        axes[0].plot(epoch, train, color=line.get_color(), ls="--", lw=1, label=f"{label} train")
        axes[1].plot(epoch, acc, label=label)
    axes[0].set(xlabel="Epoch", ylabel="cross entropy", title="(a) loss")
    axes[1].set(xlabel="Epoch", ylabel="validation accuracy", title="(b) accuracy")
    for ax in axes:
        ax.grid(alpha=0.25)
        ax.legend(fontsize=8.5)
    fig.tight_layout()
    fig.savefig(results / "iris_compare.png", dpi=220)
    plt.close(fig)


def image_compare(results):
    fig, axes = plt.subplots(1, 2, figsize=(8.6, 3.55))
    for name, label in (("l3_mnist", "MNIST"), ("l3_cifar", "CIFAR-10")):
        epoch, train, val, acc = read(results, name)
        line, = axes[0].plot(epoch, val, marker="o", label=f"{label} val")
        axes[0].plot(epoch, train, color=line.get_color(), ls="--", marker="s", lw=1, label=f"{label} train")
        axes[1].plot(epoch, acc, marker="o", label=label)
    axes[0].set(xlabel="Epoch", ylabel="cross entropy", title="(a) loss")
    axes[1].set(xlabel="Epoch", ylabel="validation accuracy", title="(b) accuracy")
    for ax in axes:
        ax.grid(alpha=0.25)
        ax.legend(fontsize=8.5)
    fig.tight_layout()
    fig.savefig(results / "image_compare.png", dpi=220)
    plt.close(fig)


def confusion_counts(results):
    """按测试集真实标签分行，列为模型预测，矩阵内标出样本数。"""
    import numpy as np
    labels = ["plane", "car", "bird", "cat", "deer", "dog", "frog", "horse", "ship", "truck"]
    for name, classes in [("mnist", list("0123456789")), ("cifar", labels)]:
        path = results / f"l3_{name}" / "predictions.csv"
        matrix = np.zeros((10, 10), dtype=int)
        with path.open(encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                matrix[int(r["true"]), int(r["predicted"])] += 1
        fig, ax = plt.subplots(figsize=(5.7, 4.3))
        ax.imshow(matrix, cmap="Blues", aspect="auto", vmin=0)
        ax.set(xticks=range(10), yticks=range(10), xticklabels=classes,
               yticklabels=classes, xlabel="Predicted", ylabel="True")
        for i, row in enumerate(matrix):
            for j, count in enumerate(row):
                color = "white" if count > 0.55 * matrix.max() else "#142e48"
                ax.text(j, i, str(count), ha="center", va="center", color=color, fontsize=10)
        ax.tick_params(labelsize=9)
        fig.tight_layout(pad=0.5)
        fig.savefig(results / f"{name}_counts.png", dpi=220)
        plt.close(fig)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, default=Path(__file__).resolve().parents[1] / "results",
                        help="各组运行目录的父目录，也用于保存汇总图")
    results = parser.parse_args().results
    iris_compare(results)
    image_compare(results)
    confusion_counts(results)
