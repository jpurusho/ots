"""Tests the report formatting functions without loading the app or its database client."""
import ast
import html
import re
import unittest
from datetime import date, datetime
from pathlib import Path
from typing import Optional

WANTED = {'_format_note', '_notes_markup', '_notes_flowables', '_generate_pdf', '_generate_cards_pdf', '_build_card_html', '_parse_date', '_iso_date', '_parse_check_note', '_period_year_month'}
tree = ast.parse((Path(__file__).parents[1] / 'main.py').read_text())
app = {'Optional': Optional, 'datetime': datetime, 'html': html, 're': re}
exec(compile(ast.Module(body=[n for n in tree.body if getattr(n, 'name', '') in WANTED], type_ignores=[]), 'main.py', 'exec'), app)


scanner_tree = ast.parse((Path(__file__).parents[1] / 'scanner.py').read_text())
scanner = {}
exec(compile(ast.Module(body=[n for n in scanner_tree.body if getattr(n, 'name', '') == 'check_date'], type_ignores=[]), 'scanner.py', 'exec'), scanner)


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

    def test_both_stored_date_formats(self):
        self.assertEqual(app['_iso_date']('12/27/2026'), '2026-12-27')
        self.assertEqual(app['_iso_date']('2026-12-27'), '2026-12-27')
        self.assertIsNone(app['_parse_date']('unclear'))

    def test_check_notes_keep_full_names(self):
        parse = app['_parse_check_note']
        self.assertEqual(parse('Check #12 from Dr. A. Smith - Tithe'), ('12', 'Dr. A. Smith', 'Tithe'))
        self.assertEqual(parse('Check #7 from Mary-Jane Roy. Amount is faint'), ('7', 'Mary-Jane Roy', ''))

    def test_scanned_year_is_checked(self):
        check = scanner['check_date']
        today = date(2027, 1, 3)
        self.assertEqual(check('12/27/2026', 'high', today), ('12/27/2026', 'high'))
        self.assertEqual(check('01/03/2027', 'high', today), ('01/03/2027', 'high'))
        self.assertEqual(check('12/27/2027', 'high', today), ('12/27/2026', 'check-year'))
        self.assertEqual(check('01/03/2026', 'high', today), ('01/03/2026', 'check-year'))

    def test_filenames_use_the_report_period(self):
        of = app['_period_year_month']
        today = date(2027, 1, 5)
        self.assertEqual(of('December 2026', today), ('2026', 'December'))
        self.assertEqual(of('Week of 12/27/2026', today), ('2026', 'December'))
        self.assertEqual(of('2026', today), ('2026', ''))


if __name__ == '__main__':
    unittest.main()
