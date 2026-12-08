#!/usr/bin/env python3
"""Check local links reachable from the site's Norwegian and English indexes."""

from __future__ import annotations

from collections import deque
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[2]
ENTRY_POINTS = (Path("index.html"), Path("index-EN.html"))
MO_PAGES = Path("api/mo")
REFERENCE_ATTRIBUTES = {"href", "src", "poster", "data", "action"}


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.references: list[tuple[int, str, str]] = []
        self.navigation_links: list[tuple[int, str]] = []
        self.anchors: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._handle_tag(tag, attrs)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._handle_tag(tag, attrs)

    def _handle_tag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = {name.lower(): value for name, value in attrs if value is not None}
        line = self.getpos()[0]

        for name in REFERENCE_ATTRIBUTES:
            value = attributes.get(name)
            if value is not None:
                self.references.append((line, name, value))

        srcset = attributes.get("srcset")
        if srcset:
            for url in _srcset_urls(srcset):
                self.references.append((line, "srcset", url))

        href = attributes.get("href")
        if tag.lower() in {"a", "area"} and href is not None:
            self.navigation_links.append((line, href))

        anchor_id = attributes.get("id")
        if anchor_id:
            self.anchors.add(anchor_id)
        if tag.lower() == "a" and attributes.get("name"):
            self.anchors.add(attributes["name"])


def _srcset_urls(srcset: str) -> list[str]:
    """Extract candidate URLs, keeping data URLs intact when they contain commas."""
    urls: list[str] = []
    index = 0

    while index < len(srcset):
        while index < len(srcset) and (srcset[index].isspace() or srcset[index] == ","):
            index += 1
        if index == len(srcset):
            break

        start = index
        while index < len(srcset) and not srcset[index].isspace():
            index += 1
        candidate = srcset[start:index]
        ends_candidate = candidate.endswith(",")
        url = candidate.rstrip(",")
        if url:
            urls.append(url)

        if not ends_candidate:
            # Skip a candidate's optional density/width descriptor.
            while index < len(srcset) and srcset[index] != ",":
                index += 1
            if index < len(srcset):
                index += 1

    return urls


def _local_target(source: Path, url: str) -> tuple[Path | None, str]:
    """Resolve a local URL to a repository path; return None for non-local URLs."""
    parsed = urlsplit(url.strip())
    if parsed.scheme or parsed.netloc:
        return None, ""

    decoded_path = unquote(parsed.path)
    if decoded_path.startswith("/"):
        target = ROOT / decoded_path.lstrip("/")
    elif decoded_path:
        target = source.parent / decoded_path
    else:
        target = source

    target = target.resolve()
    try:
        target.relative_to(ROOT)
    except ValueError:
        return target, parsed.fragment

    if target.is_dir():
        target = target / "index.html"
    return target, unquote(parsed.fragment)


def _parse_page(path: Path) -> PageParser:
    parser = PageParser()
    parser.feed(path.read_text(encoding="utf-8"))
    parser.close()
    return parser


def main() -> int:
    errors: list[str] = []
    queue: deque[Path] = deque(ROOT / entry for entry in ENTRY_POINTS)
    visited: set[Path] = set()
    parsed_pages: dict[Path, PageParser] = {}
    checked_references = 0

    def parse_page(path: Path) -> PageParser:
        if path not in parsed_pages:
            parsed_pages[path] = _parse_page(path)
        return parsed_pages[path]

    for entry in queue:
        if not entry.is_file():
            errors.append(f"Missing entry point: {entry.relative_to(ROOT)}")

    while queue:
        page = queue.popleft().resolve()
        if page in visited or not page.is_file():
            continue
        visited.add(page)
        parser = parse_page(page)

        for line, attribute, url in parser.references:
            target, fragment = _local_target(page, url)
            if target is None:
                continue

            checked_references += 1
            source_name = page.relative_to(ROOT).as_posix()
            target_name = target.relative_to(ROOT).as_posix() if target.is_relative_to(ROOT) else str(target)
            if not target.is_file():
                errors.append(
                    f"{source_name}:{line}: broken {attribute} reference {url!r}; "
                    f"target file does not exist: {target_name}"
                )
                continue

            if fragment and target.suffix.lower() in {".html", ".htm"}:
                target_parser = parse_page(target)
                if fragment not in target_parser.anchors:
                    errors.append(
                        f"{source_name}:{line}: {attribute} points to missing fragment "
                        f"#{fragment} in {target_name}"
                    )

        for line, url in parser.navigation_links:
            target, _ = _local_target(page, url)
            if target is None or not target.is_file():
                continue
            if target.suffix.lower() in {".html", ".htm"}:
                queue.append(target)

    all_mo_pages = {
        path.resolve()
        for path in (ROOT / MO_PAGES).rglob("*.html")
        if path.is_file()
    }
    unreachable = sorted(all_mo_pages - visited)

    # Check all repository HTML pages for incoming links, not just pages reached
    # from the entry points. This helps locate links to pages that are themselves
    # unreachable from the site's indexes.
    all_html_pages = [
        path.resolve()
        for path in ROOT.rglob("*.html")
        if path.is_file()
    ]
    for page in unreachable:
        inbound_links: list[str] = []
        for source in all_html_pages:
            for line, url in parse_page(source).navigation_links:
                target, _ = _local_target(source, url)
                if target is not None and target == page:
                    source_name = source.relative_to(ROOT).as_posix()
                    inbound_links.append(f"{source_name}:{line} ({url!r})")

        page_name = page.relative_to(ROOT).as_posix()
        if inbound_links:
            locations = "; ".join(sorted(inbound_links))
            errors.append(f"Unreachable MO page: {page_name}; linked from: {locations}")
        else:
            errors.append(f"Unreachable MO page: {page_name}; no inbound HTML links found")

    print(
        f"Crawled {len(visited)} HTML pages and checked {checked_references} local references; "
        f"found {len(all_mo_pages) - len(unreachable)} of {len(all_mo_pages)} MO pages."
    )
    if errors:
        print("\n".join(f"ERROR: {error}" for error in sorted(errors)))
        return 1

    print("All reachable local references are valid, and every api/mo HTML page is reachable.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
