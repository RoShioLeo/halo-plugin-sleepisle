"""Build the meal buffer hotfix from the verified SleepIsle v0.3.5 JAR."""

import argparse
from copy import copy
from hashlib import sha256
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile


BASE_SHA256 = "ad14c9bd9d5d98a27beee153e5d51a57b21165607c92ce4a2080da7e05044fb1"
PATCH = Path(__file__).with_name("meal-buffer-v035.patch").resolve()
MODULES = (
    "web/core/food.js",
    "web/core/single-meal.js",
    "web/core/week-meal.js",
    "web/core/week-menu.js",
)
VERSIONS = {
    "plugin.yaml": (b'  version: "0.3.5"', b'  version: "0.3.6"'),
    "META-INF/MANIFEST.MF": (
        b"Implementation-Version: 0.3.5\r\nImplementation-Build: 26\r\n",
        b"Implementation-Version: 0.3.6\r\nImplementation-Build: 27\r\n",
    ),
    "web/index.html": (b"v0.3.5 build 26", b"v0.3.6 build 27"),
}


def patched_modules(source):
    with TemporaryDirectory(prefix="sleepisle-meal-buffer-") as directory:
        stage = Path(directory)
        for name in MODULES:
            target = stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(source.read(name))

        subprocess.run(["git", "apply", "--whitespace=nowarn", str(PATCH)], cwd=stage, check=True)
        updated = {name: (stage / name).read_bytes() for name in MODULES}
        if any(contents == source.read(name) for name, contents in updated.items()):
            raise ValueError("The reviewed patch must update all four meal modules.")
        return updated


def build(base, destination):
    if base.resolve() == destination.resolve() or sha256(base.read_bytes()).hexdigest() != BASE_SHA256:
        raise ValueError("Supply the original v0.3.5 build 26 JAR with the recorded SHA-256.")

    destination.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(base) as source:
        expected = patched_modules(source)
        for name, (old, new) in VERSIONS.items():
            contents = source.read(name)
            if contents.count(old) != 1:
                raise ValueError(f"Unexpected version metadata in {name}.")
            expected[name] = contents.replace(old, new, 1)

        with ZipFile(destination, "w") as output:
            for entry in source.infolist():
                name = entry.filename
                contents = expected[name] if name in expected else source.read(entry)
                output.writestr(copy(entry), contents)

        with ZipFile(destination) as output:
            if output.namelist() != source.namelist() or output.testzip() is not None:
                raise ValueError("The hotfix JAR does not preserve the original archive structure.")
            for name in output.namelist():
                contents = expected[name] if name in expected else source.read(name)
                if output.read(name) != contents:
                    raise ValueError(f"Unexpected package content in {name}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    build(args.base, args.destination)
    print(f"{sha256(args.destination.read_bytes()).hexdigest()}  {args.destination.name}")
