# 深度学习实验（2026 秋）· 实验报告与代码

内蒙古大学 电子信息工程学院 · 深度学习课程实验

- 姓名：朱泓睿　学号：0242122933　班级：24电信（产教）
- 专业：电子信息科学与技术（产教融合培养）

本仓库收录四个实验的**实验报告**（PDF 及 Word 源文件）、**补全后的完整代码**和**正式运行的图表与数据**。

> 仓库地址：<https://github.com/qwerzhr12345/->

## 目录结构

```
.
├── README.md
├── requirements.txt
└── experiments/
    ├── exp01_pytorch_gradient_descent/        实验一 PyTorch 基础与梯度下降比较
    │   ├── report.pdf / report.docx
    │   ├── code/      lab1.py、lab_utils.py、compare_lr.py
    │   └── results/   l1_lr001、l1_lr01、l1_lr05、compare_lr.png
    ├── exp02_linear_logistic_regression/      实验二 多元线性回归与逻辑回归
    │   ├── report.pdf / report.docx
    │   ├── code/      lab2.py、lab_utils.py、compare.py
    │   └── results/   回归 3 组 + 分类 3 组（共 6 组）
    ├── exp03_mlp_cnn_classification/          实验三 全连接网络与卷积网络分类
    │   ├── report.pdf / report.docx
    │   ├── code/      lab3.py、lab_utils.py、compare.py
    │   └── results/   l3_iris16、l3_iris32、l3_mnist、l3_cifar
    └── exp04_rnn_lstm_text_generation/        实验四 RNN 与 LSTM 字符级文本生成
        ├── report.pdf / report.docx
        ├── code/      lab4.py、lab_utils.py、compare.py、corpus.txt
        └── results/   l4_rnn24、l4_lstm24、l4_lstm48（含 generated.txt、vocab.json）
```

每个 `results/<运行名>/` 目录下有：`config.json`（本次运行的超参数）、`history.csv`（逐 epoch 指标）、
`metrics.json`（最终测试指标）、`loss.png`（训练/验证损失曲线），分类与序列任务另有 `accuracy.png`；
分类任务另有 `confusion.png`、`predictions.csv`；实验四另有 `vocab.json` 与 `generated.txt`（每组 3 条生成文本）。

## 四个实验一览

| 实验 | 主题 | 配置 | 主要结果 |
|---|---|---|---|
| 一 | PyTorch 基础与梯度下降比较 | 手动 GD 与 autograd+SGD，lr=0.01/0.1/0.5，100 epoch | 两种实现逐 epoch 损失最大偏差 4.8×10⁻⁷；最终 MSE：0.8603 / 0.009582 / 0.009579 |
| 二 | 多元线性回归与逻辑回归 | 回归、分类各：基线、lr=0.1、batch=128，30 epoch | 回归测试 MSE：0.0376 / 0.0383 / 0.0668；分类测试准确率：91.0% / 92.5% / 84.5% |
| 三 | 全连接网络与卷积网络分类 | 鸢尾花 hidden=16/32（100 epoch）；MNIST、CIFAR-10（5 epoch，各 5000 张训练图） | 鸢尾花 90.0% / 90.0%（损失 0.299 / 0.263）；MNIST 94.98%；CIFAR-10 48.01% |
| 四 | RNN 与 LSTM 字符级文本生成 | RNN+seq24、LSTM+seq24、LSTM+seq48，10 epoch | 测试困惑度：1.368 / 1.553 / 3.345；每组给出 3 条生成文本 |

### 实验一 · PyTorch 基础与梯度下降比较

补全 `lab1.py` 的 L1-01～L1-08：张量基础操作（`arange(12).reshape(3,4)`、取第 2 列、`a @ a.T`）、
手动梯度下降（解析梯度 `2·error·x` 与 `2·error`，`torch.no_grad()` 下更新）、autograd + `torch.optim.SGD`。
数据为 x∈[-1,1] 上 200 个点，y = 3x + 2 + 0.1ε。三组学习率中 0.5 最快（约 11 epoch 即达标），
0.01 在 100 epoch 内远未收敛；三组最终都收敛到噪声下界 σ²≈0.01。
另外用 `compare_lr.py` 汇总三组 `history.csv` 画出学习率对比图 `results/compare_lr.png`。

### 实验二 · 多元线性回归与逻辑回归

补全 `lab2.py` 的 L2-01～L2-08：`RegressionModel` / `LogisticModel`（都是 `Linear(3,1)` 后 `squeeze(1)`）、
手动训练步 `train_step`、回归用 `nn.MSELoss()`、分类用 `nn.BCEWithLogitsLoss()`。
数据：x ~ N(0,1) 三列乘 [1, 5, 0.2]；回归 y = 2x₁ − 0.5x₂ + 4x₃ + 1 + 0.2ε；
分类 y = 1[1.5x₁ − 0.4x₂ + 3x₃ + 0.8ε > 0]；600/200/200 划分，标准化只用训练集统计量。
报告单列一节分析两类任务损失函数为何不同（高斯似然→MSE，伯努利似然→交叉熵）。

### 实验三 · 全连接网络与卷积网络分类

补全 `lab3.py` 的 L3-01～L3-09：`IrisMLP`（4→hidden→3，ReLU）、`SmallCNN`
（两层 3×3 卷积 padding=1、通道 16/32、2×2 最大池化、`AdaptiveAvgPool2d((4,4))`、`Linear(512,10)`）、
图像预处理 `ToTensor + Normalize(0.5,0.5)`、`nn.CrossEntropyLoss()`。
报告给出 CNN 各层输出尺寸（表 5）、MNIST 与 CIFAR-10 的混淆矩阵、各类召回率与最主要的混淆对。

### 实验四 · RNN 与 LSTM 字符级文本生成

补全 `lab4.py` 的 L4-01～L4-10：滑动窗口（目标右移一位）、`CharModel`（Embedding 32 → RNN/LSTM 64 → Linear V）、
逐时间步前向与 `[B,V,T]` 转置、交叉熵 + 梯度裁剪、按温度 0.8 的逐步采样生成。
语料 `corpus.txt` 共 288 行、9743 字符，词表 118。报告逐组引用每组 3 条生成文本（共 9 条），
从连贯性、重复与词序三方面分析，并总结了本学期四个实验的收获。

## 运行方法

环境：Python 3.12、CPU。安装依赖：

```bash
pip install -r requirements.txt
```

各实验的脚本都在对应实验目录的 `code/` 下，从该实验目录运行（`--out` 指向新目录，已有结果的目录会报错以避免覆盖）：

```bash
# 实验一
python code/lab1.py --lr 0.01 --out results_run/l1_lr001
python code/lab1.py --lr 0.1  --out results_run/l1_lr01
python code/lab1.py --lr 0.5  --out results_run/l1_lr05
python code/compare_lr.py --results results_run --out results_run/compare_lr.png

# 实验二
python code/lab2.py --task regression --out results_run/l2_reg_base
python code/lab2.py --task regression --lr 0.1 --out results_run/l2_reg_lr
python code/lab2.py --task regression --batch-size 128 --out results_run/l2_reg_batch
python code/lab2.py --task binary --out results_run/l2_bin_base
python code/lab2.py --task binary --lr 0.1 --out results_run/l2_bin_lr
python code/lab2.py --task binary --batch-size 128 --out results_run/l2_bin_batch
python code/compare.py

# 实验三（鸢尾花不需要下载数据；MNIST/CIFAR-10 首次运行加 --download）
python code/lab3.py --dataset iris --epochs 100 --out results_run/l3_iris16
python code/lab3.py --dataset iris --epochs 100 --hidden 32 --out results_run/l3_iris32
python code/lab3.py --dataset mnist --download --out results_run/l3_mnist
python code/lab3.py --dataset cifar10 --download --out results_run/l3_cifar
python code/compare.py

# 实验四
python code/lab4.py --model rnn --out results_run/l4_rnn24
python code/lab4.py --model lstm --out results_run/l4_lstm24
python code/lab4.py --model lstm --seq-len 48 --out results_run/l4_lstm48
python code/compare.py
```

说明：

- `compare.py` / `compare_lr.py` 只读取 `results/*/history.csv` 汇总画对比图，不重新训练。
- `results/` 中是随报告一起提交的**正式运行**结果，可直接查看；重新运行请用新的 `--out` 目录（上面的 `results_run/`）。
- 按课程提交规范，**数据集、虚拟环境、缓存和模型权重（`best.pt`）不纳入本仓库**；
  训练好的模型已在本地用于测试集评估，指标见各 `metrics.json`。

## 环境

| 项目 | 版本 |
|---|---|
| 系统 | Windows，CPU（device=cpu） |
| Python | 3.12.6 |
| PyTorch | 2.15.0+cpu（实验三另用 torchvision 0.29.2） |
| matplotlib | 3.11.1 |
| scikit-learn | 1.9.1（仅实验三加载鸢尾花数据） |

四个实验的统一设置：随机种子 42，每个条件只改一个变量（学习率 / 批大小 / 隐藏层宽度 / 模型结构 / 时间步长）。
