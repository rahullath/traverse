import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ChainEditor } from '@/components/plan/ChainEditor';

const routine = [
  { id: 'cat', name: 'Feed cat', minutes: 5, tier: 'essential' },
  { id: 'shower', name: 'Shower', minutes: 15, tier: 'keystone' },
  { id: 'skin', name: 'Skincare', minutes: 10, tier: 'optional' },
];

describe('ChainEditor', () => {
  let puts: any[];
  beforeEach(() => {
    puts = [];
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        puts.push(body);
        return Promise.resolve(new Response(JSON.stringify({ routine: body.routine, is_default: false }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ routine, is_default: false }), { status: 200 }));
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('each step is one line until "change"; edits tier, link and order, and saves by itself', async () => {
    render(<ChainEditor startOpen saveDelay={0} />);
    await screen.findByText('Skincare');
    // Folded: no inputs until a step is opened.
    expect(screen.queryByLabelText('step name')).toBeNull();

    // Link skincare to the step above (shower).
    fireEvent.click(screen.getByRole('button', { name: 'change Skincare' }));
    fireEvent.click(screen.getByRole('button', { name: /any order/ }));
    expect(screen.getByRole('button', { name: /after shower/ })).toBeTruthy();

    // Move skincare up one: now above shower, link follows the row.
    fireEvent.click(screen.getByRole('button', { name: 'move Skincare up' }));

    // Make feed cat the keystone: shower drops to "needed".
    fireEvent.click(screen.getByRole('button', { name: 'change Feed cat' }));
    fireEvent.click(screen.getByRole('button', { name: 'keystone' }));

    await waitFor(() => expect(puts.length).toBeGreaterThan(0));
    await screen.findByText(/^saved/);
    const saved = puts[puts.length - 1].routine;
    expect(saved.map((s: any) => s.name)).toEqual(['Feed cat', 'Skincare', 'Shower']);
    expect(saved.map((s: any) => s.tier)).toEqual(['keystone', 'optional', 'essential']);
    expect(saved[1].linked).toBe(true);
  });

  it('an unnamed step waits; the rest still saves', async () => {
    render(<ChainEditor startOpen saveDelay={0} />);
    await screen.findByText('Feed cat');
    fireEvent.click(screen.getByText('Add a step'));
    expect(await screen.findByText(/unnamed steps wait/)).toBeTruthy();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].routine.map((s: any) => s.name)).toEqual(['Feed cat', 'Shower', 'Skincare']);
    fireEvent.change(screen.getByLabelText('step name'), { target: { value: 'Water plants' } });
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1].routine[3].name).toBe('Water plants');
  });

  it('the minutes box can be cleared while typing', async () => {
    render(<ChainEditor startOpen saveDelay={0} />);
    fireEvent.click(await screen.findByRole('button', { name: 'change Shower' }));
    const box = screen.getByLabelText('minutes for Shower') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '' } });
    expect(box.value).toBe('');
    fireEvent.change(box, { target: { value: '20' } });
    await waitFor(() => expect(puts.at(-1)?.routine[1].minutes).toBe(20));
  });

  it('a removed first step never leaves the new first step linked', async () => {
    render(<ChainEditor startOpen saveDelay={0} />);
    fireEvent.click(await screen.findByRole('button', { name: 'change Shower' }));
    fireEvent.click(screen.getByRole('button', { name: /any order/ })); // link shower to feed cat
    fireEvent.click(screen.getByRole('button', { name: 'change Feed cat' }));
    fireEvent.click(screen.getByRole('button', { name: 'remove Feed cat' }));
    await waitFor(() => expect(puts.at(-1)?.routine).toHaveLength(2));
    expect(puts.at(-1).routine[0]).toMatchObject({ name: 'Shower', linked: false });
  });
});

describe('ChainEditor — building a chain from cards', () => {
  let puts: any[];
  beforeEach(() => {
    puts = [];
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        puts.push(body);
        return Promise.resolve(new Response(JSON.stringify({ routine: body.routine, is_default: false }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ routine, is_default: true }), { status: 200 }));
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('someone with no chain builds one: what has to be true → keystone → the chain', async () => {
    render(<ChainEditor saveDelay={0} />);
    // No chain yet: it opens straight on the suggestions, nothing to read first.
    expect(await screen.findByText('What has to be true when you walk out the door?')).toBeTruthy();
    expect(screen.queryByDisplayValue('Feed cat')).toBeNull();
    // Reasons are on the cards.
    expect(screen.getByText(/Clothes tell your brain the day has started/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Pack your bag/ }));
    fireEvent.click(screen.getByRole('button', { name: /Get dressed/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Wash face/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Shower/ }));
    // With a shower, the face wash is its small version, not a step of its own.
    expect(screen.getByText(/Wash face: part of the shower/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));

    expect(screen.getByText('Which one makes the rest easier once it’s done?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Shower/ }));
    fireEvent.click(screen.getByRole('button', { name: /That one/ }));

    expect(screen.getByText('About 35 minutes.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Use this chain/ }));

    await waitFor(() => expect(puts.length).toBeGreaterThan(0));
    const saved = puts.at(-1).routine;
    expect(saved.map((s: any) => s.name)).toEqual(['Shower', 'Get dressed', 'Pack your bag']);
    expect(saved[0]).toMatchObject({ tier: 'keystone', small: 'Wash face and pits', smallMinutes: 4, purpose: 'clean' });
    expect(saved[1].linked).toBe(true);
    // The editor shows the built chain, one line a step.
    expect(await screen.findByText('Get dressed')).toBeTruthy();
    expect(screen.getByText(/small: wash face and pits/)).toBeTruthy();
  });

  it('"not now" leaves the build button and a generic chain to use instead', async () => {
    render(<ChainEditor saveDelay={0} />);
    fireEvent.click(await screen.findByRole('button', { name: /Not now/ }));
    expect(screen.getByRole('button', { name: /Build my chain/ })).toBeTruthy();
    expect(screen.queryByDisplayValue('Feed cat')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Use a generic one for now/ }));
    expect(screen.getByText('Feed cat')).toBeTruthy();
  });

  it('"suggest a step" adds a card to the end of an existing chain', async () => {
    render(<ChainEditor startOpen saveDelay={0} />);
    fireEvent.click(await screen.findByRole('button', { name: /Not now/ }));
    fireEvent.click(screen.getByRole('button', { name: /Use a generic one for now/ }));
    await screen.findByText('Feed cat');
    fireEvent.click(screen.getByRole('button', { name: /Suggest a step/ }));
    // Shower is already in the chain, so it isn't suggested.
    expect(screen.queryByRole('button', { name: /^Shower/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Drink a glass of water/ }));
    fireEvent.click(screen.getByRole('button', { name: /Add 1/ }));
    await waitFor(() => expect(puts.at(-1)?.routine.map((s: any) => s.name)).toEqual(['Feed cat', 'Shower', 'Skincare', 'Drink a glass of water']));
  });

  it('a small version can be written on any step', async () => {
    render(<ChainEditor startOpen saveDelay={0} />);
    fireEvent.click(await screen.findByRole('button', { name: /Not now/ }));
    fireEvent.click(screen.getByRole('button', { name: /Use a generic one for now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'change Shower' }));
    fireEvent.change(screen.getByLabelText('smaller version of Shower'), { target: { value: 'Wash face' } });
    await waitFor(() => expect(puts.at(-1)?.routine[1]).toMatchObject({ small: 'Wash face', smallMinutes: 4 }));
  });
});
