import re
import unicodedata
import difflib
import logging
from typing import List, Dict, Any, Tuple, Optional

logger = logging.getLogger("pdf_matcher")

def clean_text(text: Optional[str]) -> str:
    """
    Cleans and normalizes text for reliable matching:
    - Applies Unicode NFKC normalization (turns ligatures like 'fi', 'fl' into standard characters).
    - Replaces line breaks and tabs with single space.
    - Strips punctuation and symbols while keeping alphanumeric words.
    - Converts to lowercase and collapses whitespace.
    """
    if not text:
        return ""
    normalized = unicodedata.normalize("NFKC", str(text))
    # Replace newlines, tabs, and hyphens at end of lines
    clean = re.sub(r"[\r\n\t]+", " ", normalized)
    clean = re.sub(r"[^\w\s]", " ", clean)
    return re.sub(r"\s+", " ", clean).strip().lower()


def strip_leading_bullets_and_numbers(text: str) -> str:
    """
    Strips leading entry numbering like '1.', '1)', '1 -', '[1]', or '• '
    which users often enter in the portal but editors omit in the published layout.
    """
    if not text:
        return ""
    # Strip patterns like '1. ', '1) ', '1 - ', 'A. ', etc.
    stripped = re.sub(r"^\s*(\d+|[a-zA-Z])[\.\)\-\:\s]+\s*", "", text.strip())
    # Strip bullet characters
    stripped = re.sub(r"^[•\-\*\u2022\u2023\u25E6\u2043\u2219]\s*", "", stripped)
    return stripped.strip()


def extract_pdf_pages_text(pdf_bytes: bytes) -> List[Tuple[int, str, str]]:
    """
    Extracts text page by page from raw PDF bytes using pypdfium2.
    Returns a list of tuples: (page_number, raw_text, cleaned_text).
    Page number is 1-indexed.
    """
    pages_data = []
    try:
        import pypdfium2 as pdfium
        doc = pdfium.PdfDocument(pdf_bytes)
        for idx in range(len(doc)):
            page_num = idx + 1
            try:
                page = doc[idx]
                textpage = page.get_textpage()
                raw_text = textpage.get_text_range() or ""
                cleaned = clean_text(raw_text)
                pages_data.append((page_num, raw_text, cleaned))
            except Exception as page_err:
                logger.warning(f"Failed to extract text from page {page_num}: {page_err}")
                pages_data.append((page_num, "", ""))
    except Exception as e:
        logger.error(f"Error opening PDF bytes with pypdfium2: {e}")
    return pages_data


def is_table_of_contents_page(cleaned_page_text: str) -> bool:
    """
    Detects if a page is a Table of Contents / Index page.
    """
    if not cleaned_page_text:
        return False
    toc_indicators = ["table of contents", "contents", "index of articles", "in this issue"]
    for ind in toc_indicators:
        if ind in cleaned_page_text:
            return True
    return False


def match_entries_against_pdf(
    pdf_bytes: bytes,
    entries: List[Any],
) -> Dict[int, Dict[str, Any]]:
    """
    Compares a list of entry objects (with .id, .title, and optional .description)
    against the text of a published PDF.

    Returns a dict mapping entry_id -> {
        'status': 'included' | 'possible' | 'not_found',
        'page_no': int or None,
        'score': float (0.0 to 1.0)
    }
    """
    pages = extract_pdf_pages_text(pdf_bytes)
    if not pages:
        logger.warning("No pages extracted from PDF. Cannot match entries.")
        return {
            getattr(e, 'id', None): {"status": "not_found", "page_no": None, "score": 0.0}
            for e in entries if getattr(e, 'id', None) is not None
        }

    results = {}

    for entry in entries:
        entry_id = getattr(entry, "id", None)
        if entry_id is None:
            continue

        raw_title = getattr(entry, "title", "") or ""
        raw_desc = getattr(entry, "description", "") or ""

        # Normalize title
        cleaned_title = clean_text(raw_title)
        title_no_num = clean_text(strip_leading_bullets_and_numbers(raw_title))
        
        # Normalize a distinctive snippet of the description for secondary validation
        desc_snippet = clean_text(raw_desc[:120]) if raw_desc else ""

        if not cleaned_title and not title_no_num:
            results[entry_id] = {"status": "not_found", "page_no": None, "score": 0.0}
            continue

        search_titles = [t for t in [cleaned_title, title_no_num] if len(t) >= 4]

        best_page = None
        best_score = 0.0
        best_status = "not_found"
        exact_match_found = False

        # Pass 1: Look for exact substring match
        for page_num, raw_text, clean_page in pages:
            if not clean_page:
                continue

            is_toc = is_table_of_contents_page(clean_page)

            for t in search_titles:
                if t in clean_page:
                    # If this is a Table of Contents page and the description snippet is NOT here,
                    # keep searching later pages for the actual article content!
                    if is_toc and desc_snippet and desc_snippet not in clean_page:
                        # Remember this page as a fallback, but keep looking
                        if not best_page:
                            best_page = page_num
                            best_score = 0.90
                            best_status = "possible"
                        continue

                    # Confirmed article match!
                    best_page = page_num
                    best_score = 1.0
                    best_status = "included"
                    exact_match_found = True
                    break

            if exact_match_found:
                break

        # Pass 2: If no exact match, try fuzzy matching (handles minor editor rephrasing)
        if not exact_match_found:
            for page_num, raw_text, clean_page in pages:
                if not clean_page:
                    continue

                for t in search_titles:
                    # Look for longest matching block using SequenceMatcher
                    matcher = difflib.SequenceMatcher(None, t, clean_page)
                    match = matcher.find_longest_match(0, len(t), 0, len(clean_page))

                    if len(t) > 0:
                        ratio = match.size / len(t)
                        if ratio > best_score:
                            best_score = round(ratio, 2)
                            best_page = page_num

            if best_score >= 0.85:
                best_status = "included"
            elif best_score >= 0.70:
                best_status = "possible"
            else:
                best_status = "not_found"
                best_page = None

        results[entry_id] = {
            "status": best_status,
            "page_no": best_page if best_status in ("included", "possible") else None,
            "score": best_score,
        }

    return results
