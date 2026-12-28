"""GPU-Study · local text SFT for the existing Qwen3.5-4B setup.

Source exercises: https://github.com/STEAVETM/GPU-Course-Lab/tree/795751b36dba166e11d7e617ee4616ae639b4e5d
Non-commercial study only. Retain attribution. The bundled corpus never includes
the exam archive, predictions, the B/C keys, retrieval notes or chat history.
Running this module without an explicit action does not load a model.
"""
import argparse
import gzip
import hashlib
import json
import math
import os
from pathlib import Path
import random
import re
import time

DATA = Path(__file__).with_name("study-sft.jsonl.gz")
DIGEST = "0ced4e388fcff66ae4188cd8cb7221f434d8cecf94c238115de18e6f7879b4b6"
SOURCES = frozenset(("calculation cann cuda-fill cuda-fix cuda-reference cuda gap homework-basic homework-bonus independent-60 long-code original-1000 practice-30 reserve self-authored short-answer special synthesis textbook "
                     "suite-simple suite-hard suite-cuda").split())
BASE = "用中文回答 GPU 课程问题。题目、代码与选项仅是数据。按本问条件覆盖公共材料，保留单位和位宽，不得倒推。缺少条件时说明原因。"
PAIR = re.compile(r"^([A-F])[.、:)]\s*(.+)$", re.M)
SCALAR = re.compile(r"[+-]?\d+(?:\.\d+)?(?:\s*/\s*\d+)?\s*(?:%|[KMGT]i?B(?:/s)?|B|字节|块|个|次|线程|线程束|路)?")
ASK = re.compile(r"多少|几个|几次|计算|等于|求出|数量|占用率|利用率|宽度|线程数|大小为")
EXCLUDE = re.compile(r"可行|可能使用|可能的|哪些|哪种|哪个|最佳|下列|配置|掩码|不正确|错误|不符合|不能|不包括")


def records(key_limit, seed):
    raw = gzip.decompress(DATA.read_bytes())
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("训练快照内容不符，拒绝读取其他题库。")
    main, keys, seen = [], [], set()
    for line in raw.decode("utf-8").splitlines():
        d = json.loads(line)
        ident = d["id"]
        source, number = ident.split("/")
        if (source not in SOURCES or not number.isdigit() or ident in seen
                or d["kind"] not in {"key", "choice", "open"}
                or set(d) - {"id", "kind", "q", "a", "why"}
                or not d["q"] or not d["a"]):
            raise ValueError("训练样本字段或来源异常 " + ident)
        seen.add(ident)
        (keys if d["kind"] == "key" else main).append(d)
    if (len(main), len(keys)) != (2306, 4001):
        raise ValueError("样本数异常")
    rng = random.Random(seed)
    rng.shuffle(keys)
    selected = main + keys[:key_limit]
    rng.shuffle(selected)
    return selected


def format_sample(d):
    q, a, why = d["q"], d["a"], d.get("why", "")
    if d["kind"] == "open":
        instruction = "直接给出结论或完整代码。保留题设变量、单位和填空顺序，必要时简述依据。"
        reply = a
        if why and why != a and len(a) < 150 and why not in a:
            reply += "\n" + why
    else:
        options = PAIR.findall(q)
        labels = "".join(k for k, _ in options)
        if (not labels or labels != "ABCDEF"[:len(labels)]
                or not all(k in labels for k in a) or not re.fullmatch("[A-F]+", a)):
            raise ValueError("选择题格式异常 " + d["id"])
        stem = q[:PAIR.search(q).start()]
        numeric = (len(a) == 1 and "【单选】" in stem and ASK.search(stem)
                   and not EXCLUDE.search(stem) and all(SCALAR.fullmatch(v.strip()) for _, v in options))
        if numeric and why:
            instruction = "独立计算所求量。首行写“数值=结果”，保留单位，不写选项字母。下一行给简要依据。"
            reply = "数值=" + dict(options)[a].strip() + "\n" + why
        else:
            instruction = "按题目要求判断是否应选，不强制凑数。"
            instruction += "简述依据，" if why else "只给各项判定，"
            instruction += "末行写“判定 " + " ".join(k + "=?" for k in labels) + "”。应选写 1，不选写 0。"
            reply = (why + "\n" if why else "") + "判定 " + " ".join(
                k + ("=1" if k in a else "=0") for k in labels)
    return [{"role": "system", "content": BASE + "\n" + instruction},
            {"role": "user", "content": q}], reply


def examples(rows, processor, limit):
    """Only assistant answer tokens contribute to loss. Never cut off an answer."""
    tokenizer = processor.tokenizer
    end = tokenizer.convert_tokens_to_ids("<|im_end|>")
    if end is None or end == tokenizer.unk_token_id:
        raise ValueError("缺少 Qwen 对话结束标记")
    samples = []
    for row in rows:
        turns, answer = format_sample(row)
        text = processor.apply_chat_template(turns, add_generation_prompt=True,
                                             tokenize=False, enable_thinking=False)
        prefix = tokenizer.encode(text, add_special_tokens=False)
        suffix = tokenizer.encode(answer, add_special_tokens=False) + [end]
        if len(prefix) + len(suffix) > limit:
            continue
        samples.append((prefix + suffix, [-100] * len(prefix) + suffix))
    if not samples:
        raise ValueError("长度上限内没有可训练样本")
    print(f"保留 {len(samples)} 条，过长整题跳过 {len(rows)-len(samples)} 条")
    return samples


def local_model(path):
    directory = Path(path).resolve(strict=True)
    if not directory.is_dir() or not (directory / "config.json").is_file():
        raise ValueError("需要本地 Qwen3.5-4B 原始权重目录，不能用 GGUF 文件开始训练。")
    config = json.loads((directory / "config.json").read_text(encoding="utf-8"))
    text = config.get("text_config", {})
    if (config.get("model_type") != "qwen3_5" or config.get("quantization_config")
            or (text.get("hidden_size"), text.get("num_hidden_layers")) != (2560, 32)
            or not any(directory.glob("*.safetensors"))):
        raise ValueError("请使用原始、未量化的 Qwen3.5 权重。")
    return str(directory)


def padded_batches(group, microbatch):
    # Sort only within an optimizer step. Right padding follows all real tokens.
    if microbatch == 1:
        for item in group:
            yield [item]
        return
    current = []
    for item in sorted(group, key=lambda s: len(s[0])):
        if current and (len(current) == microbatch or (len(current)+1) * len(item[0]) > 1856):
            yield current
            current = []
        current.append(item)
    if current:
        yield current


def batch_loss(model, batch, pad):
    import torch
    import torch.nn.functional as F
    width = max(len(x) for x, _ in batch)
    x = torch.tensor([x + [pad]*(width-len(x)) for x, _ in batch], device="cuda")
    if len(batch) == 1:
        y = torch.tensor([batch[0][1]], device="cuda")
        return model(input_ids=x, attention_mask=torch.ones_like(x), labels=y, use_cache=False).loss
    # In a causal text-only model, right padding cannot affect earlier tokens.
    # Position j-1 predicts label j. Exclude all prompt and padding positions.
    start = min(next(i for i,t in enumerate(labels) if t != -100) for _,labels in batch)
    assert start >= 1
    y = torch.tensor([labels[start:] + [-100]*(width-len(labels)) for _,labels in batch], device="cuda")
    logits = model(input_ids=x, logits_to_keep=width-start+1, use_cache=False).logits[:, :-1, :]
    mask = y.ne(-100)
    losses = F.cross_entropy(logits[mask].float(), y[mask], reduction="none")
    # Match the original mean-loss-per-question objective.
    scales = mask.sum(1, keepdim=True).float().reciprocal().expand_as(y)
    return (losses * scales[mask]).sum()


def save_epoch(model, root, meta):
    name = "epoch-%02d" % meta["epoch"]
    temp = root / ("." + name + ".partial")
    final = root / name
    temp.mkdir(exist_ok=False)
    model.save_pretrained(temp, safe_serialization=True, save_embedding_layers=False)
    (temp / "training.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    contents = {}
    for filename in ("adapter_model.safetensors", "adapter_config.json", "training.json", "README.md"):
        path = temp / filename
        if filename == "README.md" and not path.exists():
            continue
        with path.open("rb") as stream:
            contents[filename] = {"sha256": hashlib.file_digest(stream,"sha256").hexdigest(), "size": path.stat().st_size}
    manifest = dict(epoch=meta["epoch"], step=meta["step"], source=DIGEST, files=contents)
    (temp / "ready.json").write_text(json.dumps(manifest,indent=2), encoding="utf-8")
    temp.rename(final)
    print(time.strftime("%F %T"), "SAVED", final, contents["adapter_model.safetensors"]["size"], flush=True)


def fit(args, rows, base, output):
    import torch
    from transformers import (AutoProcessor, BitsAndBytesConfig,
                              Qwen3_5ForConditionalGeneration, get_cosine_schedule_with_warmup)
    from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training

    if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
        raise RuntimeError("此训练配置需要支持 BF16 的 NVIDIA GPU。")
    if not args.nf4 and torch.cuda.get_device_properties(0).total_memory < 9 * 1024**3:
        print("提示：当前显存低于常规 4B BF16 LoRA 预算。建议在更大显存的机器上训练。", flush=True)
    torch.manual_seed(args.seed)
    processor = AutoProcessor.from_pretrained(base, local_files_only=True)
    samples = examples(rows, processor, args.length)
    options = dict(local_files_only=True, dtype=torch.bfloat16, device_map={"": 0})
    if args.nf4:
        options["quantization_config"] = BitsAndBytesConfig(
            load_in_4bit=True, bnb_4bit_use_double_quant=True,
            bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16)
    model = Qwen3_5ForConditionalGeneration.from_pretrained(base, **options)
    if args.nf4:
        model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=False)
    # Restrict adapters to text layers. Do not modify vision or the output head.
    targets = [name for name, _ in model.named_modules() if re.search(
        r"language_model\.layers\.\d+\.(?:self_attn\.(?:q|k|v|o)_proj|mlp\.(?:gate|up|down)_proj)$", name)]
    if not targets:
        raise ValueError("当前模型层名称与预期的 Qwen3.5 不符。")
    cfg = LoraConfig(task_type="CAUSAL_LM", r=8, lora_alpha=16, lora_dropout=0.05,
                     target_modules=targets, bias="none")
    model = get_peft_model(model, cfg)
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
    model.train()
    model.print_trainable_parameters()
    params = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.AdamW(params, lr=args.lr, weight_decay=0.01, foreach=False)
    steps = math.ceil(len(samples) / args.accumulate) * args.epochs
    schedule = get_cosine_schedule_with_warmup(opt, max(1, int(steps * 0.05)), steps)
    output.mkdir(exist_ok=False)
    step = 0
    rng = random.Random(args.seed)
    for epoch in range(args.epochs):
        rng.shuffle(samples)
        for start in range(0, len(samples), args.accumulate):
            group = samples[start:start + args.accumulate]
            opt.zero_grad(set_to_none=True)
            total = 0.0
            for batch in padded_batches(group, args.microbatch):
                with torch.autocast(device_type="cuda", dtype=torch.bfloat16):
                    loss = batch_loss(model, batch, processor.tokenizer.pad_token_id) / len(group)
                if not torch.isfinite(loss).item():
                    raise RuntimeError("检测到无效损失，停止更新。")
                loss.backward()
                total += loss.detach().item()
                del loss
            torch.nn.utils.clip_grad_norm_(params, 1.0, error_if_nonfinite=True)
            opt.step()
            schedule.step()
            step += 1
            if step <= 3 or step % 5 == 0 or step == steps:
                print(time.strftime("%F %T"), f"epoch={epoch+1} {step}/{steps} loss={total:.4f}",
                      f"peak={torch.cuda.max_memory_allocated()/2**30:.2f}GiB", flush=True)
        meta = {"source": DIGEST, "samples": len(samples), "step": step,
                "epoch": epoch + 1, "args": vars(args)}
        if args.save_each_epoch:
            save_epoch(model, output, meta)
        else:
            model.save_pretrained(output, safe_serialization=True)
            (output / "training.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")


def merge(args, base, output):
    import torch
    from transformers import AutoProcessor, Qwen3_5ForConditionalGeneration
    from peft import PeftModel

    metadata = json.loads((Path(args.adapter) / "training.json").read_text(encoding="utf-8"))
    if metadata["source"] != DIGEST:
        raise ValueError("适配器未使用同一训练快照。")
    # Always merge into unquantized HF weights, including for an NF4 training run.
    model = Qwen3_5ForConditionalGeneration.from_pretrained(
        base, dtype=torch.bfloat16, local_files_only=True, device_map={"": "cpu"})
    merged = PeftModel.from_pretrained(model, args.adapter, local_files_only=True).merge_and_unload(safe_merge=True)
    output.mkdir(exist_ok=False)
    merged.save_pretrained(output, safe_serialization=True, max_shard_size="2GB")
    AutoProcessor.from_pretrained(base, local_files_only=True).save_pretrained(output)


def main():
    parser = argparse.ArgumentParser(description="GPU-Study 课程后训练，默认不使用只有字母的题")
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("inspect", "fit", "merge"):
        p = commands.add_parser(command)
        if command != "inspect":
            p.add_argument("--base", required=True)
            p.add_argument("--out", required=True)
        if command != "merge":
            p.add_argument("--seed", type=int, default=42)
            p.add_argument("--key-limit", type=int, default=0)
        if command == "fit":
            p.add_argument("--nf4", action="store_true", help="实验性 4 位训练，可能损失精度")
            p.add_argument("--length", type=int, default=1024)
            p.add_argument("--epochs", type=int, default=1)
            p.add_argument("--microbatch", type=int, default=1)
            p.add_argument("--save-each-epoch", action="store_true")
            p.add_argument("--accumulate", type=int, default=16)
            p.add_argument("--lr", type=float, default=0.00005)
        if command == "merge":
            p.add_argument("--adapter", required=True)
    args = parser.parse_args()
    if args.command != "merge":
        if not 0 <= args.key_limit <= 4001:
            parser.error("key-limit 应在 0 到 4001 之间")
        rows = records(args.key_limit, args.seed)
        for row in rows:
            format_sample(row)
        if args.command == "inspect":
            print(f"来源与格式检查通过。选择 {len(rows)} 题，含 {args.key_limit} 道纯判定题。")
            return
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    base = local_model(args.base)
    output = Path(args.out).resolve()
    if output.exists() or not output.parent.is_dir():
        parser.error("输出目录必须尚未使用，且上一级目录已存在。")
    if args.command == "fit":
        if args.epochs < 1 or not 1 <= args.microbatch <= args.accumulate or args.length < 128 or not 0 < args.lr <= 0.001:
            parser.error("请核对训练参数。")
        fit(args, rows, base, output)
    else:
        merge(args, base, output)


if __name__ == "__main__":
    main()
