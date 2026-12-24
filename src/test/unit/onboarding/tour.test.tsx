import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Page } from '@/components/tv';
import { TOUR_KEY, TOUR_STEPS, startingStep } from '@/components/tv/Tour';

const dialog = () => screen.queryByRole('dialog', { name: 'a quick tour' });

// jsdom lays nothing out, so give marked elements a size to be "on screen".
function sized(name: string) {
  const el = document.createElement('div');
  el.dataset.tourTarget = name;
  el.getBoundingClientRect = () => ({ top: 100, left: 20, width: 300, height: 80, right: 320, bottom: 180, x: 20, y: 100, toJSON() {} });
  return el;
}

describe('the tour', () => {
  afterEach(() => { localStorage.clear(); window.history.replaceState(null, '', '/'); vi.restoreAllMocks(); });

  it('starts on the first visit to Today, not on other pages', () => {
    expect(startingStep('today', '', null)).toBe(0);
    expect(startingStep('plan', '', null)).toBeNull();
    expect(startingStep('settings', '', null)).toBeNull();
    expect(startingStep('today', '', { done: true })).toBeNull();
  });

  it('resumes an unfinished tour on the page its step belongs to', () => {
    expect(startingStep('plan', '', { step: 3 })).toBe(3);
    expect(startingStep('today', '', { step: 3 })).toBeNull();
    expect(startingStep('plan', '?tour=4', { done: true })).toBe(4);
    expect(startingStep('today', '?tour', { done: true })).toBe(0);
    expect(startingStep('today', '?tour=99', null)).toBe(0);
  });

  it('explains anchors, the chain and the keystone, and visits Settings', () => {
    const all = TOUR_STEPS.map(s => s.text).join(' ');
    expect(all).toMatch(/An anchor is/);
    expect(all).toMatch(/keystone/);
    expect(new Set(TOUR_STEPS.map(s => s.page))).toEqual(new Set(['today', 'plan', 'settings']));
  });

  it('lights up the real thing, moves on within a page, and keeps progress', () => {
    render(<Page active="today"><p>day</p></Page>);
    document.querySelector('main')!.append(sized('now'));
    expect(screen.getByText('tour · 1 of 9')).toBeTruthy();
    expect(screen.getByText('What now', { selector: '.tv-tour__title' })).toBeTruthy();
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByText('Can’t get going?', { selector: '.tv-tour__title' })).toBeTruthy();
    expect(localStorage.getItem(TOUR_KEY)).toBe('step:1');
    fireEvent.click(screen.getByText('Back'));
    expect(screen.getByText('What now', { selector: '.tv-tour__title' })).toBeTruthy();
  });

  it('when the thing isn’t on screen, shows a centred card instead of breaking', () => {
    render(<Page active="today"><p>day</p></Page>);
    expect(document.querySelector('.tv-tour-layer')!.getAttribute('data-place')).toBe('middle');
    expect(document.querySelector('.tv-tour-ring')).toBeNull();
  });

  it('Next on the last step of a page goes to the next page', () => {
    localStorage.setItem(TOUR_KEY, 'step:1');
    const assign = vi.fn();
    const loc = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...loc, search: '', set href(v: string) { assign(v); } } });
    render(<Page active="today"><p>day</p></Page>);
    fireEvent.click(screen.getByText('Next'));
    expect(assign).toHaveBeenCalledWith('/plan?tour=2');
    expect(localStorage.getItem(TOUR_KEY)).toBe('step:2');
    Object.defineProperty(window, 'location', { configurable: true, value: loc });
  });

  it('one tap skips all of it, and it stays skipped', () => {
    const { unmount } = render(<Page active="today"><p>x</p></Page>);
    fireEvent.click(screen.getByText('Skip the tour'));
    expect(dialog()).toBeNull();
    expect(localStorage.getItem(TOUR_KEY)).toBe('done');
    unmount();
    render(<Page active="today"><p>x</p></Page>);
    expect(dialog()).toBeNull();
  });

  it('Escape ends it', () => {
    render(<Page active="today"><p>x</p></Page>);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(dialog()).toBeNull();
  });

  it('pages without the nav (sign-in, first run) never show it', () => {
    render(<Page><p>x</p></Page>);
    expect(dialog()).toBeNull();
  });
});
