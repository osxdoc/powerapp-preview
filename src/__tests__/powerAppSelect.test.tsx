// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EvalScope, PowerAppRuntime } from '../engine/runtime';
import type { ControlNode } from '../msapp/types';
import { PowerAppSelect } from '../renderer/PowerAppSelect';

const items = [{ Value: 'First' }, { Value: 'Second' }, { Value: 'Third' }];
let container: HTMLDivElement;
let root: Root;

function renderSelect(selectedIndex: number, allowEmpty: boolean) {
  const updateControlState = vi.fn();
  const runtime = {
    evalControlProp: (_control: ControlNode, prop: string) => {
      if (prop === 'Items') return items;
      if (prop === 'Selected') return items[selectedIndex] ?? null;
      if (prop === 'AllowEmptySelection') return allowEmpty;
      return undefined;
    },
    updateControlState,
  } as unknown as PowerAppRuntime;

  act(() => root.render(
    <PowerAppSelect
      runtime={runtime}
      control={{ name: 'Dropdown', templateName: 'dropdown' } as ControlNode}
      scope={{} as EvalScope}
      style={{ width: 200, height: 36 }}
      displayMode="edit"
      tooltip=""
      kind="dropdown"
      getDisplayLabel={(item) => (item as { Value?: string } | null)?.Value ?? ''}
    />
  ));
  const trigger = container.querySelector('[role="combobox"]')!;
  return { trigger, updateControlState };
}

function press(target: Element, key: string) {
  act(() => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('PowerAppSelect popup', () => {
  it.each([0, 1, 2])('keeps selected item %i when opening and confirming an optional dropdown', (index) => {
    const { trigger, updateControlState } = renderSelect(index, true);
    press(trigger, 'Enter');
    press(trigger, 'Enter');
    expect(updateControlState).toHaveBeenCalledWith(
      'Dropdown', { selected: items[index], selectedItems: [items[index]] }, expect.objectContaining({ prop: 'OnChange' })
    );
  });

  it('still permits explicit empty selection with the keyboard', () => {
    const { trigger, updateControlState } = renderSelect(0, true);
    press(trigger, 'Enter');
    press(trigger, 'ArrowUp');
    press(trigger, 'Enter');
    expect(updateControlState).toHaveBeenCalledWith(
      'Dropdown', { selected: null, selectedItems: [] }, expect.objectContaining({ prop: 'OnChange' })
    );
  });

  it('does not shift keyboard selection when no empty row exists', () => {
    const { trigger, updateControlState } = renderSelect(1, false);
    press(trigger, 'Enter');
    press(trigger, 'Enter');
    expect(updateControlState).toHaveBeenCalledWith(
      'Dropdown', { selected: items[1], selectedItems: [items[1]] }, expect.objectContaining({ prop: 'OnChange' })
    );
  });

  it('ignores scrolls within the portaled popup but closes on outside scroll', () => {
    const { trigger } = renderSelect(0, true);
    press(trigger, 'Enter');
    const popup = document.querySelector('[role="listbox"]')!;
    const scroller = popup.querySelector('[role="option"]')!.parentElement!;
    act(() => scroller.dispatchEvent(new Event('scroll')));
    expect(document.querySelector('[role="listbox"]')).toBe(popup);
    act(() => container.dispatchEvent(new Event('scroll')));
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('still closes on resize', () => {
    const { trigger } = renderSelect(0, true);
    press(trigger, 'Enter');
    act(() => window.dispatchEvent(new Event('resize')));
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });
});
