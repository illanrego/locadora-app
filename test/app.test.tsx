// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value() { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value() { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); },
  });
});

afterEach(() => cleanup());
beforeEach(() => window.localStorage.clear());

describe('accessible Locadora shelf', () => {
  it('opens title search from the 2D header', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Buscar título' }));
    expect(screen.getByRole('dialog', { name: 'Buscar título' })).toBeInTheDocument();
  });
  it('renders the normal shelf without provider or Stremio catalogue controls', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Ação e aventura' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Inspecionar Agent 327/i })).toBeInTheDocument();
    expect(screen.queryByText(/Seus streamings/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Stremio catalogue/i)).not.toBeInTheDocument();
    expect(screen.getByText('Acervo de demonstração')).toBeInTheDocument();
  });

  it('inspects a tape and adds it to the independent Cesta', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Inspecionar Agent 327/i }));
    const dialog = screen.getByRole('dialog', { name: /Agent 327/i });
    expect(within(dialog).getByRole('button', { name: 'Assistir — integração em desenvolvimento' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Colocar na Cesta' }));
    expect(screen.getByLabelText('1 / 10')).toBeInTheDocument();
  });

  it('keeps Cesta anonymous until Balcão asks for a member session', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Inspecionar Agent 327/i }));
    const inspection = screen.getByRole('dialog', { name: /Agent 327/i });
    await user.click(within(inspection).getByRole('button', { name: 'Colocar na Cesta' }));
    await user.click(within(inspection).getByRole('button', { name: 'Fechar' }));
    await user.click(screen.getByRole('button', { name: /Cesta/ }));
    const basket = screen.getByRole('dialog', { name: 'Cesta' });
    await user.click(within(basket).getByRole('button', { name: /^Alugar/ }));
    expect(await within(basket).findByText('Entre na sua Carteirinha para alugar.')).toBeInTheDocument();
    await user.click(within(basket).getByRole('button', { name: 'Abrir Carteirinha' }));
    expect(await screen.findByRole('dialog', { name: 'Conta' })).toBeInTheDocument();
  });

  it('keeps anonymous saved tapes locally and exposes them through Salvos', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Inspecionar Agent 327/i }));
    const inspection = screen.getByRole('dialog', { name: /Agent 327/i });
    await user.click(within(inspection).getByRole('button', { name: 'Salvar para depois' }));
    expect(within(inspection).getByRole('button', { name: 'Remover de Ver depois' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(inspection).getByRole('button', { name: 'Fechar' }));
    await user.click(screen.getByRole('button', { name: 'Salvos' }));
    const saved = screen.getByRole('dialog', { name: 'Salvos' });
    expect(within(saved).getByText('Agent 327: Operation Barbershop')).toBeInTheDocument();
    expect(await within(saved).findByText('Salvas só neste dispositivo.')).toBeInTheDocument();
  });

  it('keeps series in manual-development mode and switches locale', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));
    await user.click(screen.getByRole('button', { name: 'Séries' }));
    expect(await screen.findByRole('button', { name: /Inspecionar The Flash/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument());
    expect(document.documentElement.lang).toBe('en-US');
  });

  it('opens the year choices in the app-rendered picker', async () => {
    const user = userEvent.setup();
    render(<App />);

    const picker = screen.getByRole('button', { name: 'Ano da loja' });
    expect(picker).toHaveAttribute('aria-expanded', 'false');
    await user.click(picker);

    const options = screen.getByRole('listbox', { name: 'Ano da loja' });
    expect(picker).toHaveAttribute('aria-expanded', 'true');
    await user.click(within(options).getByRole('option', { name: '1998' }));
    expect(picker).toHaveTextContent('1998');
    expect(screen.queryByRole('listbox', { name: 'Ano da loja' })).not.toBeInTheDocument();
  });

  it('keeps media configuration in secondary settings and desktop-only', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));
    await user.click(screen.getByRole('button', { name: 'Fontes de mídia' }));
    const dialog = screen.getByRole('dialog', { name: 'Fontes de mídia' });
    expect(within(dialog).getByText('Abra o aplicativo desktop para usar o cofre do sistema.')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Manifest URL')).not.toBeInTheDocument();
  });

  it('keeps anonymous browsing while making member login participation-time and desktop-only', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Ação e aventura' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Conta' }));
    const dialog = screen.getByRole('dialog', { name: 'Conta' });
    expect(await within(dialog).findByText('Abra o aplicativo desktop para entrar na sua Locadora.')).toBeInTheDocument();
    fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
    expect(screen.queryByRole('dialog', { name: 'Conta' })).not.toBeInTheDocument();
  });

  it('keeps Quick Watch automatic by default and persists an explicit opt-out', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));
    const toggle = screen.getByRole('button', { name: 'Quick Watch automático' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    first.unmount();

    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));
    expect(screen.getByRole('button', { name: 'Quick Watch automático' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the settings drawer free of the native player banner and exposes only the approved tape controls', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));

    const drawer = screen.getByRole('region', { name: 'Ajustes' });
    expect(drawer).not.toHaveTextContent(/Player:/i);
    expect(drawer).not.toHaveTextContent(/Copyright|mpv\/MPlayer\/mplayer2/i);
    expect(within(drawer).getByRole('checkbox', { name: 'Baixar e guardar fitas alugadas' })).toBeInTheDocument();
    expect(within(drawer).getByRole('checkbox', { name: 'Devolver automaticamente' })).toBeInTheDocument();
    expect(within(drawer).getByRole('spinbutton', { name: 'Prazo da locação (dias)' })).toBeInTheDocument();
    expect(within(drawer).queryByLabelText('Espaço para fitas (GB)')).not.toBeInTheDocument();
    expect(within(drawer).queryByLabelText('Proporção de envio')).not.toBeInTheDocument();
    expect(within(drawer).queryByLabelText('Porta de pares')).not.toBeInTheDocument();
  });

  it('opens saved and favorite titles in inspection and can add them to Cesta', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Inspecionar Agent 327/i }));
    let inspection = screen.getByRole('dialog', { name: /Agent 327/i });
    await user.click(within(inspection).getByRole('button', { name: 'Salvar para depois' }));
    await user.click(within(inspection).getByRole('button', { name: 'Marcar como favorita' }));
    await user.click(within(inspection).getByRole('button', { name: 'Fechar' }));
    await user.click(screen.getByRole('button', { name: 'Salvos' }));
    let saved = screen.getByRole('dialog', { name: 'Salvos' });
    await user.click(within(saved).getByRole('button', { name: /Inspecionar Agent 327/i }));
    inspection = screen.getByRole('dialog', { name: /Agent 327/i });
    expect(screen.queryByRole('dialog', { name: 'Salvos' })).not.toBeInTheDocument();
    await user.click(within(inspection).getByRole('button', { name: 'Fechar' }));
    await user.click(screen.getByRole('button', { name: 'Salvos' }));
    saved = screen.getByRole('dialog', { name: 'Salvos' });
    await user.click(within(saved).getByRole('tab', { name: 'Favoritas' }));
    await user.click(within(saved).getByRole('button', { name: /Inspecionar Agent 327/i }));
    inspection = screen.getByRole('dialog', { name: /Agent 327/i });
    await user.click(within(inspection).getByRole('button', { name: 'Colocar na Cesta' }));
    expect(screen.getByLabelText('1 / 10')).toBeInTheDocument();
  });

  it('exposes the immersive toggle in the header and keeps the 2D shelf usable', async () => {
    render(<App />);
    expect(screen.getByRole('button', { name: 'Modo imersivo' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Inspecionar Agent 327/i })).toBeInTheDocument();
  });

  it('keeps voluntary support separate from Cesta and account state', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Me pague um café' }));
    const dialog = screen.getByRole('dialog', { name: 'Me pague um café' });
    expect(within(dialog).getByText('A LOCADORA É GRÁTIS')).toBeInTheDocument();
    expect(screen.getByLabelText('0 / 10')).toBeInTheDocument();
  });
});
