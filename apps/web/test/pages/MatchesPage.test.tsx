import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiRequestError } from '../../src/services/api';
import { makeMatch, makeUser, pickCard, renderApp } from '../support/utils';

const me = makeUser({ id: 'u1', displayName: 'Rey' });

function mockApi() {
  vi.spyOn(api, 'listPlayers').mockResolvedValue({
    players: [
      { id: 'u2', displayName: 'Kylo' },
      { id: 'u1', displayName: 'Rey' },
    ],
  });
  return vi.spyOn(api, 'listMatches').mockResolvedValue({ matches: [] });
}

async function fillForm(user: ReturnType<typeof userEvent.setup>, result: string) {
  const form = await screen.findByRole('form', { name: 'Report match' });
  const f = within(form);
  await pickCard(user, 'Your leader', 'Luke Skywalker, Faithful Friend');
  await pickCard(user, 'Your base', 'Echo Base', 'echo base sor');
  await user.selectOptions(f.getByLabelText('Opponent'), 'Kylo');
  await pickCard(user, "Opponent's leader", 'Darth Vader, Dark Lord of the Sith');
  await pickCard(user, "Opponent's base", 'Command Center');
  await user.click(f.getByLabelText(result));
  return f;
}

describe('MatchesPage', () => {
  it('is titled Report game', async () => {
    mockApi();
    renderApp('/matches', me);
    expect(await screen.findByRole('heading', { level: 1, name: 'Report game' })).toBeInTheDocument();
  });

  it('needs login', async () => {
    renderApp('/matches', null);
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('does not offer yourself as an opponent', async () => {
    mockApi();
    renderApp('/matches', me);
    const opponent = await screen.findByLabelText('Opponent');
    await within(opponent).findByRole('option', { name: 'Kylo' });
    expect(within(opponent).queryByRole('option', { name: 'Rey' })).not.toBeInTheDocument();
  });

  it('reports a match, says it awaits confirmation and refreshes the list', async () => {
    const listMatches = mockApi();
    const pending = makeMatch({
      status: 'pending',
      confirmedAt: null,
      confirmedBy: null,
      autoConfirmAt: '2026-02-02T00:00:00.000Z',
    });
    const report = vi.spyOn(api, 'reportMatch').mockResolvedValue({ match: pending });
    renderApp('/matches', me);
    const user = userEvent.setup();

    const form = await fillForm(user, 'Win');
    listMatches.mockResolvedValue({ matches: [pending] });
    await user.click(form.getByRole('button', { name: 'Report match' }));

    expect(report).toHaveBeenCalledWith({
      leaderId: 'luke-skywalker-faithful-friend',
      baseId: 'echo-base',
      opponentId: 'u2',
      opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
      opponentBaseId: 'command-center',
      result: 'win',
    });
    const status = await form.findByRole('status');
    expect(status).toHaveTextContent('Match reported: +16 for you. It counts once Kylo confirms it, or automatically on');
    expect(status).toHaveTextContent(new Date('2026-02-02T00:00:00.000Z').toLocaleString());
    expect(listMatches).toHaveBeenLastCalledWith({ mine: true });
    expect(await screen.findByTestId('match-m1')).toHaveTextContent('Awaiting confirmation');

    // Own deck is kept, the opponent side is cleared for the next report.
    expect(form.getByRole('button', { name: 'Your leader' })).toHaveAccessibleDescription(/^Luke Skywalker/);
    expect(form.getByRole('button', { name: "Opponent's leader" })).toHaveAccessibleDescription('Choose a leader…');
    expect(form.getByLabelText('Opponent')).toHaveValue('');
    expect(form.getByLabelText('Win')).not.toBeChecked();
    // The switch goes back to Draw for the next report.
    expect(form.getByLabelText('Draw')).toBeChecked();
  });

  it('sends draws and opponent wins', async () => {
    mockApi();
    const report = vi.spyOn(api, 'reportMatch').mockResolvedValue({ match: makeMatch({ outcome: 'draw' }) });
    renderApp('/matches', me);
    const user = userEvent.setup();

    const form = await fillForm(user, 'Draw');
    await user.click(form.getByRole('button', { name: 'Report match' }));
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ result: 'draw' }));

    await fillForm(user, 'Lose');
    await user.click(form.getByRole('button', { name: 'Report match' }));
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ result: 'loss' }));
  });

  it('does not submit until everything is filled in', async () => {
    mockApi();
    const report = vi.spyOn(api, 'reportMatch');
    renderApp('/matches', me);
    const user = userEvent.setup();

    const form = await screen.findByRole('form', { name: 'Report match' });
    await user.click(within(form).getByRole('button', { name: 'Report match' }));
    expect(report).not.toHaveBeenCalled();
  });

  it('asks for both decks before sending', async () => {
    mockApi();
    const report = vi.spyOn(api, 'reportMatch');
    renderApp('/matches', me);
    const user = userEvent.setup();

    const form = within(await screen.findByRole('form', { name: 'Report match' }));
    await pickCard(user, 'Your leader', 'Luke Skywalker, Faithful Friend');
    await user.selectOptions(form.getByLabelText('Opponent'), 'Kylo');
    await user.click(form.getByLabelText('Win'));
    await user.click(form.getByRole('button', { name: 'Report match' }));

    expect(await form.findByRole('alert')).toHaveTextContent('Choose both leaders and both bases.');
    expect(report).not.toHaveBeenCalled();
  });

  it('shows server errors', async () => {
    mockApi();
    vi.spyOn(api, 'reportMatch').mockRejectedValue(
      new ApiRequestError(400, 'There is no active season to report matches in'),
    );
    renderApp('/matches', me);
    const user = userEvent.setup();

    const form = await fillForm(user, 'Win');
    await user.click(form.getByRole('button', { name: 'Report match' }));
    expect(await form.findByRole('alert')).toHaveTextContent('no active season');
  });
});
