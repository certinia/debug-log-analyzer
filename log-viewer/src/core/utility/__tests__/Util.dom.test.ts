/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 *
 * @jest-environment jsdom
 */
import { describe, expect, it } from '@jest/globals';

import { isEditable } from '../Util.js';

// jsdom has no isContentEditable; a browser reads it from the attribute.
Object.defineProperty(HTMLElement.prototype, 'isContentEditable', {
  get(this: HTMLElement) {
    return this.getAttribute('contenteditable') === 'true';
  },
});

describe('isEditable', () => {
  it('answers for each kind of element', () => {
    const editableText = document.createElement('div');
    editableText.setAttribute('contenteditable', 'true');
    const elements = {
      input: document.createElement('input'),
      checkbox: Object.assign(document.createElement('input'), { type: 'checkbox' }),
      textarea: document.createElement('textarea'),
      select: document.createElement('select'),
      contenteditable: editableText,
      button: document.createElement('button'),
      div: document.createElement('div'),
    };

    const answers = Object.fromEntries(
      Object.entries(elements).map(([name, el]) => [name, isEditable(el)]),
    );

    expect(answers).toEqual({
      input: true,
      checkbox: true,
      textarea: true,
      select: true,
      contenteditable: true,
      button: false,
      div: false,
    });
  });
});
