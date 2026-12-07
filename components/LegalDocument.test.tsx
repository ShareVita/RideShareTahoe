import { render, screen } from '@testing-library/react';
import LegalDocument from './LegalDocument';

const TEXT = `Last Updated: January 1, 2026

1. Information We Collect

1.1 Personal Data

Name: We collect your name.

4.4 Cost-Sharing Guidelines:
- Drivers may only request gas, tolls, and parking
- Example: A $60 trip split 3 ways

11. Data Controller

Data Controller: ShareVita (for the RideShareTahoe program).
Contact: legal@sharevita.org

Disputes follow the Terms at https://ridesharetahoe.com/tos, including arbitration.`;

it('adds headings, lists, bold labels and links without changing the text', () => {
  const { container } = render(<LegalDocument>{TEXT}</LegalDocument>);

  const squash = (s: string) => s.replace(/^- /gm, '').replace(/\s+/g, '');
  expect(squash(container.textContent ?? '')).toBe(squash(TEXT));

  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    '1. Information We Collect',
    '11. Data Controller',
  ]);
  expect(screen.getByRole('heading', { level: 3, name: '1.1 Personal Data' })).toBeInTheDocument();
  expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'Drivers may only request gas, tolls, and parking',
    'Example: A $60 trip split 3 ways',
  ]);
  // Labels are bolded at the start of paragraph lines only, never inside list items.
  expect([...container.querySelectorAll('strong')].map((s) => s.textContent)).toEqual([
    'Last Updated:',
    'Name:',
    '4.4 Cost-Sharing Guidelines:',
    'Data Controller:',
    'Contact:',
  ]);
  expect(screen.getByRole('link', { name: 'legal@sharevita.org' })).toHaveAttribute(
    'href',
    'mailto:legal@sharevita.org'
  );
  expect(screen.getByRole('link', { name: 'https://ridesharetahoe.com/tos' })).toHaveAttribute(
    'href',
    'https://ridesharetahoe.com/tos'
  );
});
