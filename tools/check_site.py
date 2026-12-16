#!/usr/bin/env python3
"""Check local links, anchors and the side menu in a built Jekyll site.

Usage: python3 tools/check_site.py [_site]

External URLs are not checked. Every page rendered with the documentation
layout must have a consistent side menu: at most one link marked with
aria-current="page", that link must point to the page itself and every branch
around it must be open, and only one <details> element per name may be open.
"""

from __future__ import annotations

import sys
from collections import Counter
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


REFERENCE_ATTRIBUTES = ("href", "src", "poster", "data", "action")
HTML_SUFFIXES = {".html", ".htm"}
NAV_ID = "docs-nav"


@dataclass
class MenuLink:
    line: int
    href: str
    current: bool
    branches_open: list[bool]


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.references: list[tuple[int, str, str]] = []
        self.anchors: set[str] = set()
        self.has_menu = False
        self.menu_links: list[MenuLink] = []
        self.menu_groups: list[tuple[int, str, bool]] = []
        self._nav_depth = 0
        self._open_details: list[bool] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._handle_tag(tag.lower(), attrs, closes_itself=False)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._handle_tag(tag.lower(), attrs, closes_itself=True)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if not self._nav_depth:
            return
        if tag == "nav":
            self._nav_depth -= 1
        elif tag == "details" and self._open_details:
            self._open_details.pop()

    def _handle_tag(self, tag: str, attrs: list[tuple[str, str | None]], closes_itself: bool) -> None:
        attributes = {name.lower(): value for name, value in attrs}
        values = {name: value for name, value in attributes.items() if value is not None}
        line = self.getpos()[0]

        for name in REFERENCE_ATTRIBUTES:
            if name in values:
                self.references.append((line, name, values[name]))
        for url in _srcset_urls(values.get("srcset", "")):
            self.references.append((line, "srcset", url))
        if tag == "meta" and values.get("http-equiv", "").lower() == "refresh":
            url = _refresh_url(values.get("content", ""))
            if url:
                self.references.append((line, "meta refresh", url))

        if values.get("id"):
            self.anchors.add(values["id"])
        if tag == "a" and values.get("name"):
            self.anchors.add(values["name"])

        if tag == "nav":
            if self._nav_depth:
                self._nav_depth += 1
            elif values.get("id") == NAV_ID:
                self.has_menu = True
                self._nav_depth = 1
            return
        if not self._nav_depth:
            return

        if tag == "details":
            is_open = "open" in attributes
            self.menu_groups.append((line, values.get("name", ""), is_open))
            if not closes_itself:
                self._open_details.append(is_open)
        elif tag == "a" and "href" in values:
            self.menu_links.append(
                MenuLink(
                    line=line,
                    href=values["href"],
                    current=values.get("aria-current") == "page",
                    branches_open=list(self._open_details),
                )
            )


def _srcset_urls(srcset: str) -> list[str]:
    urls = []
    for candidate in srcset.split(","):
        parts = candidate.split()
        if parts and not parts[0].startswith("data:"):
            urls.append(parts[0])
    return urls


def _refresh_url(content: str) -> str:
    for part in content.split(";"):
        name, _, value = part.strip().partition("=")
        if name.strip().lower() == "url":
            return value.strip().strip("'\"")
    return ""


def _resolve(site: Path, source: Path, url: str) -> tuple[Path | None, str]:
    """Return the file a local URL points to, or None for external URLs."""
    parsed = urlsplit(url.strip())
    if parsed.scheme or parsed.netloc:
        return None, ""

    path = unquote(parsed.path)
    if path.startswith("/"):
        target = site / path.lstrip("/")
    elif path:
        target = source.parent / path
    else:
        target = source

    target = target.resolve()
    if target.is_dir():
        target = target / "index.html"
    return target, unquote(parsed.fragment)


def _check_menu(page: Path, parser: PageParser, site: Path, name: str) -> list[str]:
    errors = []
    current_links = [link for link in parser.menu_links if link.current]

    if len(current_links) > 1:
        lines = ", ".join(str(link.line) for link in current_links)
        errors.append(f"{name}: side menu marks {len(current_links)} links as the current page (lines {lines})")

    for link in current_links:
        target, _ = _resolve(site, page, link.href)
        if target != page:
            errors.append(f"{name}:{link.line}: aria-current link {link.href!r} does not point to this page")
        if not all(link.branches_open):
            errors.append(f"{name}:{link.line}: menu branch around the current page is not open")

    for link in parser.menu_links:
        target, _ = _resolve(site, page, link.href)
        if target == page and not link.current:
            errors.append(f"{name}:{link.line}: menu link to this page lacks aria-current=\"page\"")

    open_groups = Counter(group for _, group, is_open in parser.menu_groups if is_open)
    for group, count in sorted(open_groups.items()):
        if count > 1:
            errors.append(f"{name}: {count} open menu categories share name={group!r}")

    return errors


def main() -> int:
    site = Path(sys.argv[1] if len(sys.argv) > 1 else "_site").resolve()
    if not site.is_dir():
        print(f"ERROR: built site not found: {site}")
        return 1

    pages = sorted(path.resolve() for path in site.rglob("*") if path.suffix.lower() in HTML_SUFFIXES)
    parsed: dict[Path, PageParser] = {}

    def parse(path: Path) -> PageParser:
        if path not in parsed:
            parser = PageParser()
            parser.feed(path.read_text(encoding="utf-8", errors="replace"))
            parser.close()
            parsed[path] = parser
        return parsed[path]

    errors: list[str] = []
    checked = 0
    menu_pages = 0

    for page in pages:
        name = page.relative_to(site).as_posix()
        parser = parse(page)

        for line, attribute, url in parser.references:
            target, fragment = _resolve(site, page, url)
            if target is None:
                continue
            checked += 1
            if not target.is_relative_to(site):
                errors.append(f"{name}:{line}: {attribute} {url!r} points outside the site")
                continue
            if not target.is_file():
                errors.append(f"{name}:{line}: broken {attribute} {url!r}; missing {target.relative_to(site).as_posix()}")
                continue
            if fragment and fragment != "top" and target.suffix.lower() in HTML_SUFFIXES:
                if fragment not in parse(target).anchors:
                    errors.append(
                        f"{name}:{line}: {attribute} {url!r} points to missing anchor "
                        f"#{fragment} in {target.relative_to(site).as_posix()}"
                    )

        if parser.has_menu:
            menu_pages += 1
            errors.extend(_check_menu(page, parser, site, name))

    if not menu_pages:
        errors.append("no pages with the side menu were found; was the site built with Jekyll?")

    print(f"Checked {checked} local references in {len(pages)} HTML pages; {menu_pages} pages have the side menu.")
    if errors:
        print("\n".join(f"ERROR: {error}" for error in errors))
        return 1
    print("All local links, anchors and side menus are valid.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
