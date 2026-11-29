import { act, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { i18n } from '@/shared/i18n';
import { renderWithProviders } from '@/test/render';

import { DurationText } from './values';

describe('DurationText', () => {
  it('writes days, hours and minutes in the UI language and leaves out zero parts', async () => {
    renderWithProviders(
      <ul>
        <li>
          <DurationText minutes={1505} />
        </li>
        <li>
          <DurationText minutes={120} />
        </li>
        <li>
          <DurationText minutes={0} />
        </li>
        <li>
          <DurationText minutes={null} />
        </li>
      </ul>,
    );
    expect(await screen.findByText('1 hr 1 j 5 mnt')).toBeInTheDocument();
    expect(screen.getByText('2 j')).toBeInTheDocument();
    expect(screen.getByText('0 mnt')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();

    await act(() => i18n.changeLanguage('en'));
    expect(await screen.findByText('1 d 1 h 5 min')).toBeInTheDocument();
    await act(() => i18n.changeLanguage('id'));
  });
});
