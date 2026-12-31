"""Tests the report formatting functions without loading the app or its database client."""
import ast
import html
import re
import unittest
from datetime import datetime
from pathlib import Path
from typing import Optional

WANTED = {'_format_note', '_notes_markup', '_notes_flowables', '_generate_pdf', '_generate_cards_pdf', '_build_card_html'}
tree = ast.parse((Path(__file__).parents[1] / 'main.py').read_text())
app = {'Optional': Optional, 'datetime': datetime, 'html': html, 're': re}
exec(compile(ast.Module(body=[n for n in tree.body if getattr(n, 'name', '') in WANTED], type_ignores=[]), 'main.py', 'exec'), app)


class ReportOutputTest(unittest.TestCase):
    def test_table_with_missing_sunday_rows(self):
        pdf = app['_generate_pdf']('T', '2026', ['Date', 'General', 'Total'],
                                   [['1/4/2026', 'Snow <closed> & cancelled ^1', ''], ['1/11/2026', '$1', '$1']],
                                   ['Total', '$1', '$1'], span_rows=[0])
        self.assertTrue(pdf.startswith(b'%PDF'))

    def test_long_notes_flow_below_cards(self):
        card = {'title': 'T', 'date': '1/4/2026', 'rows': [], 'total': '$0', 'notes': ['long ' * 3000]}
        self.assertTrue(app['_generate_cards_pdf']('T', 'P', [card], notes=['x'] * 80).startswith(b'%PDF'))

    def test_overlapping_tags_print_as_typed(self):
        self.assertEqual(app['_notes_markup']('<b><i>x</b></i>'), '&lt;b&gt;&lt;i&gt;x&lt;/b&gt;&lt;/i&gt;')

    def test_auto_email_has_additional_note_only(self):
        body = app['_build_card_html']({'general': 1, 'report_notes': '<b>Hi</b>', 'scan_data': {'notes': 'SECRET'}}, 'C')
        self.assertIn('<b>Hi</b>', body)
        self.assertNotIn('SECRET', body)


if __name__ == '__main__':
    unittest.main()
