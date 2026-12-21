// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { TapeSettingsGroup } from '../src/components/TapeSettingsGroup';
import {
  DEFAULT_TAPE_SETTINGS,
  readTapeSettings,
} from '../src/rentals/tapeSettings';

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('rented-tape settings group', () => {
  it('keeps only the master, automatic-return and period controls in the settings group', () => {
    render(<TapeSettingsGroup locale="pt-BR" />);

    const group = screen.getByRole('group', { name: 'Fitas alugadas' });
    expect(within(group).getByRole('checkbox', { name: 'Baixar e guardar fitas alugadas' })).toBeChecked();
    expect(within(group).getByRole('checkbox', { name: 'Devolver automaticamente' })).toBeChecked();
    expect(within(group).getByRole('spinbutton', { name: 'Prazo da locação (dias)' })).toHaveValue(7);
    expect(within(group).queryByLabelText('Espaço para fitas (GB)')).not.toBeInTheDocument();
    expect(within(group).queryByLabelText('Proporção de envio')).not.toBeInTheDocument();
    expect(within(group).queryByLabelText('Porta de pares')).not.toBeInTheDocument();
    expect(within(group).queryByText(/próximo início/i)).not.toBeInTheDocument();
    expect(DEFAULT_TAPE_SETTINGS).toEqual({
      enabled: true,
      autoReturn: true,
      days: 7,
      maxGb: 6,
      ratio: 0,
      peerPort: 6881,
    });
    expect(readTapeSettings()).toEqual(DEFAULT_TAPE_SETTINGS);
    // Reading the controls never writes a key.
    expect(Object.keys(window.localStorage)).toHaveLength(0);
  });

  it('writes the master switch without changing the hidden or relocated values', async () => {
    const user = userEvent.setup();
    render(<TapeSettingsGroup locale="pt-BR" />);
    const group = screen.getByRole('group', { name: 'Fitas alugadas' });

    await user.click(within(group).getByRole('checkbox', { name: 'Baixar e guardar fitas alugadas' }));
    expect(readTapeSettings()).toEqual({ ...DEFAULT_TAPE_SETTINGS, enabled: false });
  });

  it('keeps the master switch keyboard reachable and labelled', () => {
    render(<TapeSettingsGroup locale="pt-BR" />);
    const group = screen.getByRole('group', { name: 'Fitas alugadas' });

    const checkbox = within(group).getByRole('checkbox', { name: 'Baixar e guardar fitas alugadas' });
    checkbox.focus();
    expect(checkbox).toHaveFocus();
  });

  it('persists automatic return and disables the period while it is off', async () => {
    const user = userEvent.setup();
    render(<TapeSettingsGroup locale="pt-BR" />);
    const group = screen.getByRole('group', { name: 'Fitas alugadas' });
    const automatic = within(group).getByRole('checkbox', { name: 'Devolver automaticamente' });
    const days = within(group).getByRole('spinbutton', { name: 'Prazo da locação (dias)' });

    await user.click(automatic);
    expect(days).toBeDisabled();
    expect(within(group).getByText('Desligado: as fitas ficam neste aparelho até você devolver.')).toBeInTheDocument();
    expect(readTapeSettings()).toEqual({ ...DEFAULT_TAPE_SETTINGS, autoReturn: false });
  });

  it('commits valid days on blur and Enter', async () => {
    const user = userEvent.setup();
    render(<TapeSettingsGroup locale="pt-BR" />);
    const days = screen.getByRole('spinbutton', { name: 'Prazo da locação (dias)' });

    await user.clear(days);
    await user.type(days, '30');
    await user.tab();
    expect(readTapeSettings().days).toBe(30);

    await user.clear(days);
    await user.type(days, '45{Enter}');
    expect(readTapeSettings().days).toBe(45);
    expect(days).toHaveValue(45);
  });

  it.each(['', '0', '366', '2.5'])('reverts invalid days %j without changing storage', async (value) => {
    const user = userEvent.setup();
    render(<TapeSettingsGroup locale="pt-BR" />);
    const days = screen.getByRole('spinbutton', { name: 'Prazo da locação (dias)' });

    await user.clear(days);
    if (value) await user.type(days, value);
    await user.tab();
    expect(days).toHaveValue(7);
    expect(readTapeSettings().days).toBe(7);
  });

  it('uses the English labels in en-US', () => {
    render(<TapeSettingsGroup locale="en-US" />);
    const group = screen.getByRole('group', { name: 'Rented tapes' });
    expect(within(group).getByRole('checkbox', { name: 'Download and keep rented tapes' })).toBeChecked();
    expect(within(group).getByRole('checkbox', { name: 'Return automatically' })).toBeChecked();
    expect(within(group).getByRole('spinbutton', { name: 'Rental period (days)' })).toHaveValue(7);
    expect(within(group).queryByLabelText('Space for tapes (GB)')).not.toBeInTheDocument();
    expect(within(group).queryByLabelText('Share ratio')).not.toBeInTheDocument();
    expect(within(group).queryByLabelText('Peer port')).not.toBeInTheDocument();
  });
});
