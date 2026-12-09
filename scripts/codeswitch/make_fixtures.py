"""Generate test/fixtures/codeswitch-metrics.json from the real Python package.

The TypeScript port in src/bench/codeswitch-metrics.ts is checked against
these fixtures by test/codeswitch-metrics.test.ts. Every expected value here
comes from calling thai-codeswitch-asr's own functions
(https://github.com/jjordanxstw/thai-codeswitch-asr, MIT licence).

How to run (from the repository root; needs uv and network access):

    uv venv /tmp/csw-venv
    VIRTUAL_ENV=/tmp/csw-venv uv pip install \
        "git+https://github.com/jjordanxstw/thai-codeswitch-asr@99020c52bcde93b465da1f02a1de2bb0c72839d0"
    /tmp/csw-venv/bin/python -I scripts/codeswitch/make_fixtures.py test/fixtures/codeswitch-metrics.json
    pnpm test

Run with -I so nothing from the current directory shadows the package. The
output is deterministic (the fuzz cases use a fixed seed).

Fixture sections:
- normalize: input, normalize() output, and the output after each step;
- steps: single step function applied to a raw input (cases from tests/test_normalize.py);
- tokenize: input and [text, kind] tokens;
- utterances: per-utterance scores, as report._utterance_to_dict writes them;
- corpora: overall and per-density-bucket totals, as report.corpus_to_dict writes them;
- conventions: find_convention_problems() results;
- density_buckets: DensityBucket.of() at the boundaries.
"""

from __future__ import annotations

import json
import random
import sys
import unicodedata
from importlib import metadata
from pathlib import Path

from thai_codeswitch_asr import normalize as norm
from thai_codeswitch_asr.conventions import find_convention_problems
from thai_codeswitch_asr.metrics import DensityBucket, score_utterance
from thai_codeswitch_asr.report import _utterance_to_dict, corpus_to_dict
from thai_codeswitch_asr.scoring import CorpusScore
from thai_codeswitch_asr.tokens import tokenize

ZWSP = "​"
NBSP = " "
MAI_EK, MAI_THO, SARA_U, SARA_AM, SARA_AA = "่", "้", "ุ", "ำ", "า"
SARA_II, SARA_I, NIKHAHIT, THANTHAKHAT, PHINTHU = "ี", "ิ", "ํ", "์", "ฺ"

# --- normalize() inputs: tests/test_normalize.py pipeline cases plus our own ---------
NORMALIZE_INPUTS = [
    # from tests/test_normalize.py
    "ＡＰＩ" + ZWSP + " ๒ ตัว",
    "ป" + MAI_EK + ZWSP + SARA_U,
    "เดี๋ยว Deploy ขึ้น Production ก่อน แล้วค่อย Review PR นะ",
    "ประชุม๙โมงนะครับ, อย่าลืมเปิดZoom!",
    "งบ ๑,๒๐๐,๐๐๐ บาท (ประมาณ 1.2 ล้าน)",
    "เด็กๆชอบใช้ ChatGPT ทำการบ้านเเล้ว",
    "ไป​กรุงเทพฯ​กัน",
    "",
    " ... !!! ",
    "ดีๆ", "ดี ๆ", "Deploy!", "deploy", "เเก้", "แก้", "๒๐๒๖", "2026", "ใช้API", "ใช้ api",
    "เดี๋ยว Deploy ขึ้น Production ก่อนนะ!",
    "ราคา๑,๕๐๐บาท",
    # Thai only
    "ไปกินข้าวกันไหม",
    "วันนี้อากาศดีมาก แต่พรุ่งนี้ฝนอาจจะตก",
    # English only
    "Deploy to Production, then REVIEW the PR.",
    "Hello World",
    # mixed
    "ผู้ป่วยกินยา paracetamol วันละสามครั้ง",
    "ผู้ป่วยกินยาParacetamol 500mg วันละ ๓ ครั้ง",
    # Thai digits
    "เลขที่ ๑๒๓/๔๕ หมู่ ๖",
    "พ.ศ. ๒๕๖๙ เวลา ๑๐.๓๐ น.",
    # other decimal digits
    "٣٤ and १२ and \U0001d7d8\U0001d7e2",
    # full-width ASCII
    "Ｈｅｌｌｏ！ １２３",
    "ใช้ＡＰＩตัวใหม่",
    # zero-width and other format characters
    "ไป" + ZWSP + "ทำงาน" + ZWSP + "ที่" + ZWSP + "office",
    "ทด‌สอบ‍นะ⁠ครับ﻿­‎",
    # เเ typing variants
    "เเก้ไขเเล้ว",
    "เเม่เเละเเมว",
    # SARA AM as NIKHAHIT + SARA AA, tone-mark ordering
    "น" + NIKHAHIT + SARA_AA,
    "น" + NIKHAHIT + MAI_THO + SARA_AA + "ใจ",
    "น" + MAI_THO + NIKHAHIT + SARA_AA,
    "น" + SARA_AM + MAI_THO,
    "ก" + NIKHAHIT + SARA_AA + "ลัง",
    "ท" + MAI_THO + SARA_II,
    "สิทธ" + THANTHAKHAT + SARA_I,
    "ก" + MAI_EK + MAI_EK + "อน",
    "ท" + MAI_EK + SARA_I + PHINTHU,
    "น" + MAI_THO + SARA_AM + MAI_THO,
    # apostrophes
    "don't won’t 'quoted' rock'n'roll",
    "it's ok ที่ 'ร้าน' นะ",
    # punctuation and symbols
    "ok,thanks จริงเหรอ? real-time ci/cd 50% ฿100 ok 👍",
    "C++ กับ C# และ node.js",
    "๏ข่าว๚ะ \"quoted\" (วงเล็บ) [tag] {x} <y>",
    # numbers with commas and points
    "1,000 12,345,678 1,500.75 1,5 1,0000 a,000",
    "3.5 v2.0.1 node.js 5. .5 10.30",
    "ราคา 1,234.50 บาท ลด 12.5%",
    # MAIYAMOK spacing
    "เด็กๆชอบ ต่าง  ๆ  นานา testๆ",
    # spacing / whitespace
    "  a\t\tb\n c" + NBSP + "d　e  \x1cf\x85g ",
    "deployขึ้นproductionก่อน ราคา100บาท เวอร์ชัน3.5ครับ",
    # case edge cases (Python str.lower vs JS toLowerCase)
    "İSTANBUL ΟΔΟΣ ΣΑΣ Straße ǅ K Ω",
    "café café ร้านcafé",
    # other scripts
    "привет мир ใช้ gpt4 2 รอบ",
    "東京 タワー",
    # superscripts, fractions, ordinal indicators, modifier letters
    "m² ½ 1ª 2º xʰ ⁱ",
    # paiyannoi
    "กรุงเทพฯ ฯลฯ",
]

# --- single steps applied to raw input (tests/test_normalize.py) -----------------
STEP_CASES = {
    "remove_format_characters": [
        f"ทด{c}สอบ" for c in ["​", "‌", "‍", "⁠", "﻿", "­", "‎"]
    ] + [ZWSP.join(["เดี๋ยว", "deploy", "ก่อน"]), f"a b{NBSP}c"],
    "fold_fullwidth": ["ＡＰＩ１！", "ราคา API 100"],
    "lowercase": ["Deploy ขึ้น Production", "ภาษาไทยไม่มีตัวพิมพ์ใหญ่", "İSTANBUL ΟΔΟΣ"],
    "to_nfc": ["café", "ป" + MAI_EK + SARA_U, "น้ำ"],
    "to_ascii_digits": ["๐๑๒๓๔๕๖๗๘๙", "ประชุม ๙ โมง", "٣٤", "m²"],
    "remove_punctuation": [
        "ok,thanks", "จริงเหรอ?", '"deploy"', "real-time", "ci/cd", "50%", "฿100", "ok 👍",
        "m²", "๏ข่าว๚ะ", "1,000", "12,345,678", "1,500.75", "1,5", "1,0000", "a,000",
        "3.5", "v2.0.1", "node.js", "เสร็จแล้ว.", "5.", ".5", "don't", "don’t",
        "'quoted'", "กรุงเทพฯ", "ดีๆ", "เดี๋ยวนี้ น้ำ สิทธิ์", "a\tb\nc",
    ],
    "fix_thai_typing_errors": [
        "เเก้ไข", "เก่ง", "ท" + NIKHAHIT + SARA_AA, "น" + NIKHAHIT + MAI_THO + SARA_AA,
        "น" + MAI_THO + NIKHAHIT + SARA_AA, "น" + SARA_AM + MAI_THO, "ท" + MAI_THO + SARA_II,
        "สิทธ" + THANTHAKHAT + SARA_I, "ก" + MAI_EK + MAI_EK + "อน", "ท" + SARA_I + SARA_I,
        "น" + MAI_THO + SARA_AM + MAI_THO, "น้ำ", "แก้ไข", "สิทธิ์", "ที่", "ปุ่ม", "กำลัง",
        "เดี๋ยว", "ก็", "ฤๅษี", "ค่ำ", "ท" + MAI_EK + SARA_I + PHINTHU, "deploy production",
    ],
    "normalize_spacing": [
        "ใช้api", "apiตัวใหม่", "ราคา100บาท", "เวอร์ชัน3.5ครับ", "deployขึ้นproductionก่อน",
        "ไปกินข้าว แล้วค่อยกลับ", "เดี๋ยวนี้", "covid19 gpt4", "ร้านcafé", "ดีๆ", "ดี ๆ",
        "เด็กๆชอบ", "ต่าง  ๆ  นานา", "testๆ", f"  a\t\tb\n c{NBSP}d　e  ", "", " \t\n",
    ],
}

# --- tokenize() inputs (tests/test_tokens.py) --------------------------------------
TOKENIZE_INPUTS = [
    "น้ำ", "เดี๋ยว", "ไป กิน", "ดี ๆ", "deploy", "covid19", "gpt4", "5g", "mp3", "v2.0.1", "café",
    "0", "2026", "3.5", "1.2.3", "๒๐๒๖", "привет", "ใช้api", "node.js", "5.", "ok, thanks!",
    "ประชุม 9 โมง zoom", "", " ", " \t\n ", "ใช้ api 2 ตัว", "ß ø ª º ʰ ﬀ",
]

# --- utterances: (id, reference, hypothesis) ----------------------------------------
UTTERANCES = [
    # tests/test_metrics.py
    ("m-perfect", "เดี๋ยว deploy ขึ้น production ก่อน", "เดี๋ยว deploy ขึ้น production ก่อน"),
    ("m-wrong-word", "deploy ก่อนนะ", "develop ก่อนนะ"),
    ("m-thai-script", "deploy ก่อน", "ดีพลอย ก่อน"),
    ("m-tone", "ไม่ใช่", "ไม้ใช่"),
    ("m-format", "เดี๋ยว Deploy ขึ้น Production ก่อนนะ!", "เดี๋ยวdeployขึ้นproductionก่อนนะ"),
    ("m-thai-spacing", "ไปกินข้าว", "ไป กิน ข้าว"),
    ("m-thai-digits", "ประชุม ๙ โมง", "ประชุม 9 โมง"),
    ("m-number", "ได้ 100", "ได้ 200"),
    ("m-empty-both", "", ""),
    ("m-empty-punct-ref", "!!", "อะไร"),
    ("m-empty-hyp", "deploy ก่อน", ""),
    ("m-case", "API", "api"),
    ("c-letter", "deploy ก่อนนะ", "deplay ก่อนนะ"),
    ("c-tone-deletion", "ข้าว", "ขาว"),
    ("c-thai-space", "ไป กิน", "ไปกิน"),
    ("c-set-up", "set up", "setup"),
    ("c-empty-ref", "", "abc"),
    ("t-thai-script-term", "deploy แล้ว review PR", "ดีพลอยแล้ว review PR"),
    ("t-case-punct", "ใช้ API ตัวใหม่", "ใช้api, ตัวใหม่"),
    ("t-translated", "ส่ง email หน่อย", "ส่งอีเมลหน่อย"),
    ("t-no-english", "ไปกินข้าว", "ไป eat ข้าว"),
    ("s-combined", "เดี๋ยว Deploy ขึ้น Production ก่อน", "เดี๋ยวดีพลอยขึ้น production ก่อน"),
    ("s-set-up-thai", "set up ระบบ", "setup ระบบ"),
    ("s-empty-ref", "", "สวัสดี"),
    ("s-email-qa", "ส่ง Email ให้ทีม QA", "ส่งอีเมลให้ทีม qa"),
    ("d-low-boundary", "ab" + "ก" * 8, "ab" + "ก" * 8),
    ("d-medium-boundary", "abc กขค", "abc กข"),
    ("d-other-scripts", "ใช้ gpt4 2 รอบ привет", "ใช้ gpt 4 2 รอบ"),
    # tests/test_scoring.py
    ("sc-thai-only", "ไปกินข้าวกัน", "ไปกินข้าวกัน"),
    ("sc-low", "เดี๋ยวขอเช็กอีกรอบก่อนส่งให้หัวหน้า ok", "เดี๋ยวขอเช็กอีกรอบก่อนส่งให้หัวหน้า"),
    ("sc-medium", "เดี๋ยว deploy ขึ้น server ก่อน", "เดี๋ยวดีพลอยขึ้น server ก่อน"),
    ("sc-high", "review PR แล้ว merge", "review PR แล้ว merge"),
    ("sc-short", "ก", "ข"),
    ("sc-long", "กขคงจฉชซฌญ", "กขคงจฉชซฌญ"),
    ("sc-insert-only", "", "ก"),
    ("sc-match-one", "ก", "ก"),
    ("sc-deploy", "deploy", "deploy"),
    ("sc-terms-missing", "api app pr", "ไม่มีเลย"),
    # the medical example
    ("med-thai-script", "ผู้ป่วยกินยา paracetamol วันละสามครั้ง", "ผู้ป่วยกินยาพาราเซตามอลวันละสามครั้ง"),
    ("med-digit", "ผู้ป่วยกินยา paracetamol วันละสามครั้ง", "ผู้ป่วยกินยา paracetamol วันละ 3 ครั้ง"),
    ("med-empty", "ผู้ป่วยกินยา paracetamol วันละสามครั้ง", ""),
    ("med-exact-case", "ผู้ป่วยกินยา paracetamol วันละสามครั้ง", "ผู้ป่วยกินยา Paracetamol วันละสามครั้ง"),
    # Thai only / English only
    ("thai-sub", "วันนี้อากาศดีมาก", "วันนี้อากาศดีมาก ๆ"),
    ("thai-typing", "แก้ไขแล้ว น้ำ", "เเก้ไขเเล้ว น" + NIKHAHIT + MAI_THO + SARA_AA),
    ("thai-zwsp", "ไปทำงาน", "ไป" + ZWSP + "ทำ" + ZWSP + "งาน"),
    ("eng-only", "deploy to production then review the PR", "deploy the production and review PR"),
    ("eng-repeat-terms", "pr pr merge pr", "pr merge merge"),
    ("eng-fullwidth", "API key", "ＡＰＩ ｋｅｙ"),
    ("eng-apostrophe", "don't stop", "dont stop"),
    ("eng-apostrophe-2", "it’s fine", "it s fine"),
    # numbers
    ("num-comma", "ราคา 1,500 บาท", "ราคา 1500 บาท"),
    ("num-thai-digits", "ราคา ๑,๕๐๐.๕๐ บาท", "ราคา 1500.50 บาท"),
    ("num-point", "version 2.0.1", "version 2 0 1"),
    ("num-percent", "ลด 50%", "ลด 50 เปอร์เซ็นต์"),
    ("num-mixed", "เวลา 10.30 น.", "เวลา 10:30 น"),
    # punctuation and symbols
    ("punct-only-hyp", "สวัสดีครับ", "!!! ???"),
    ("punct-cplusplus", "เขียน C++ กับ C#", "เขียน c กับ c"),
    ("punct-paiyannoi", "กรุงเทพฯ", "กรุงเทพ"),
    ("maiyamok", "เด็กๆ ชอบ", "เด็ก ๆ ชอบ"),
    ("maiyamok-written-out", "ดีๆ", "ดีดี"),
    # heavy mixing / density
    ("dens-high", "deploy production server api review merge ก", "deploy production ก"),
    ("dens-medium", "ส่ง email ไป", "ส่ง e-mail ไป"),
    ("dens-low", "วันนี้ประชุมเรื่องงบประมาณประจำปี ok", "วันนี้ประชุมเรื่องงบประมาณประจำปีโอเค"),
    ("dens-digits-only", "2026", "2025"),
    ("dens-other-script", "привет", "привет мир"),
    # case edge cases
    ("case-sigma", "ΟΔΟΣ ไป", "οδος ไป"),
    ("case-dotted-i", "İstanbul ไป", "istanbul ไป"),
    ("case-latin1", "café Straße", "cafe strasse"),
    # long-ish
    (
        "long",
        "เดี๋ยวช่วง afternoon เราจะ sync กับทีม backend เรื่อง API rate limit แล้วค่อย deploy ขึ้น staging ก่อนนะครับ",
        "เดี๋ยวช่วงอาฟเตอร์นูนเราจะ sync กับทีมแบ็กเอนด์เรื่อง api rate limits แล้วค่อย deploy ขึ้น staging ก่อนนะคะ",
    ),
]

CORPORA = {
    "all-curated": None,  # every curated utterance
    "test-scoring-pairs": ["sc-thai-only", "sc-low", "sc-medium", "sc-high"],
    "short-vs-long": ["sc-short", "sc-long"],
    "empty-reference-insertions": ["sc-insert-only", "sc-match-one"],
    "pooled-recall": ["sc-deploy", "sc-terms-missing"],
    "medical": ["med-thai-script", "med-digit", "med-empty", "med-exact-case"],
    "single-thai": ["sc-thai-only"],
    "empty": [],
}

CONVENTION_INPUTS = [
    # tests/test_conventions.py
    "เดี๋ยว deploy ขึ้น production ก่อน แล้วค่อย review PR นะ", "ประชุม 9 โมง",
    "โตขึ้น 50 เปอร์เซ็นต์", "ราคา 1,500 บาท", "version 2.0.1 ออกแล้ว", "เด็ก ๆ ชอบ Node.js",
    "follow-up กับลูกค้า", "ไปกินข้าว.", "ทุกคน, ok?", "API กับ AWS", "อ่านหนังสือ",
    "umbrella กับ hummus", "[noise] ไป", "ไป (หัวเราะ) นะ", "ไป <unk>", "ไป ] นะ", "โต 50%",
    "ราคา ฿100", "เขียน C++", "R&D", "ประชุม 10:30", "วันที่ 5 ก.ค.", "ปี พ.ศ. 2569", "10.30 น.",
    "ไป U.S. เลย", "ของ ฯลฯ", "กรุงเทพฯ", "เอ่อ ไป deploy", "ไป อืม นะ", "Um deploy", "uhh ok",
    "[x] 50% 10:30 ก.ค. ฯลฯ เอ่อ", "โตขึ้น 50% (หัวเราะ)",
    # our own
    "e.g. i.e. U.S.A. ที่ ม.มหิดล", "hmmm ok mmm อ่า", "ไป เอ่อ นะ", "๑๐ : ๓๐", "_um_ xum umx",
]

DENSITIES = [0.0, 0.001, 0.2, 0.2001, 0.5, 0.5001, 1.0, 1 / 3, 2 / 10, 5 / 10]

FUZZ_ALPHABET = (
    list("กขคงจนมยรลวสอหาิีึืุู่้๊๋ัำเแโใไๆฯ็์ํะ")
    + ["ำ", "ํ", "เเ", "ํา"]
    + list("abcdeiklmnoprstuyABCDEPRZ0123456789")
    + list("๐๑๒๓๔๕๖๗๘๙")
    + list(" .,'’-!?%฿()\"/:")
    + ["  ", "\t", "\n", ZWSP, NBSP, "­", "Ａ", "ａ", "１", "́", "\x85", "　"]
    + list("привет") + ["٣", "é", "ß", "ª", "ʰ"]
    + [" deploy ", " api ", " pr ", " review ", " 1,500 ", " 3.5 ", "don't"]
)


def fuzz_text(rng: random.Random, max_len: int) -> str:
    return "".join(rng.choice(FUZZ_ALPHABET) for _ in range(rng.randint(0, max_len)))


def steps_of(text: str) -> list[str]:
    out = []
    for step in norm.STEPS:
        text = step(text)
        out.append(text)
    return out


def utterance_entry(uid: str, ref: str, hyp: str) -> dict:
    score = score_utterance(ref, hyp)
    return {"input_reference": ref, "input_hypothesis": hyp, **_utterance_to_dict(uid, score)}


def corpus_entry(name: str, triples: list[tuple[str, str, str]]) -> dict:
    scores = {uid: score_utterance(ref, hyp) for uid, ref, hyp in triples}
    document = corpus_to_dict(CorpusScore.from_scores(scores))
    return {
        "name": name,
        "ids": [uid for uid, _, _ in triples],
        "overall": document["overall"],
        "by_density_bucket": document["by_density_bucket"],
    }


def main(output: Path) -> None:
    rng = random.Random(20261209)
    fuzz_normalize = [fuzz_text(rng, 30) for _ in range(300)]
    fuzz_pairs = [(f"fuzz-{i:03d}", fuzz_text(rng, 25), fuzz_text(rng, 25)) for i in range(200)]

    curated_ids = {uid for uid, _, _ in UTTERANCES}
    assert len(curated_ids) == len(UTTERANCES), "duplicate utterance ID"
    by_id = {uid: (uid, ref, hyp) for uid, ref, hyp in UTTERANCES + fuzz_pairs}

    corpora = []
    for name, ids in CORPORA.items():
        chosen = UTTERANCES if ids is None else [by_id[uid] for uid in ids]
        corpora.append(corpus_entry(name, list(chosen)))
    corpora.append(corpus_entry("fuzz", fuzz_pairs))
    corpora.append(corpus_entry("everything", UTTERANCES + fuzz_pairs))

    document = {
        "source": {
            "package": "thai-codeswitch-asr",
            "version": metadata.version("thai-codeswitch-asr"),
            "url": "https://github.com/jjordanxstw/thai-codeswitch-asr",
            "commit": json.loads(
                metadata.distribution("thai-codeswitch-asr").read_text("direct_url.json") or "{}"
            ).get("vcs_info", {}).get("commit_id"),
            "python": sys.version.split()[0],
            "unicode": unicodedata.unidata_version,
            "generator": "scripts/codeswitch/make_fixtures.py",
        },
        "normalize": [
            {"input": text, "output": norm.normalize(text), "steps": steps_of(text)}
            for text in NORMALIZE_INPUTS + fuzz_normalize
        ],
        "steps": [
            {"step": name, "input": text, "output": getattr(norm, name)(text)}
            for name, inputs in STEP_CASES.items()
            for text in inputs
        ],
        "tokenize": [
            {"input": text, "tokens": [[t.text, t.kind.value] for t in tokenize(text)]}
            for text in TOKENIZE_INPUTS + [norm.normalize(t) for t in NORMALIZE_INPUTS]
        ],
        "utterances": [utterance_entry(uid, ref, hyp) for uid, ref, hyp in UTTERANCES + fuzz_pairs],
        "corpora": corpora,
        "conventions": [
            {"input": text, "problems": [[p.kind, p.text, p.advice] for p in find_convention_problems(text)]}
            for text in CONVENTION_INPUTS
        ],
        "density_buckets": [{"density": d, "bucket": DensityBucket.of(d).value} for d in DENSITIES],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(document, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(
        f"wrote {output}: {len(document['normalize'])} normalize, {len(document['steps'])} steps, "
        f"{len(document['tokenize'])} tokenize, {len(document['utterances'])} utterances, "
        f"{len(corpora)} corpora, {len(document['conventions'])} conventions"
    )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(f"usage: python -I {sys.argv[0]} OUTPUT.json")
    main(Path(sys.argv[1]))
