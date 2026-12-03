/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import type { ReactiveController, ReactiveControllerHost } from 'lit';

/**
 * Watches the host's own box, and any extra elements, for as long as the host is connected.
 *
 * `onResize` takes the entries as the native callback does, so a caller reading
 * a box must handle an empty report itself.
 */
export class ResizeController implements ReactiveController {
  private readonly _host: ReactiveControllerHost & Element;
  private readonly _onResize: (entries: readonly ResizeObserverEntry[]) => void;
  private _observer: ResizeObserver | null = null;
  private readonly _targets = new Set<Element>();
  private _connected = false;

  constructor(
    host: ReactiveControllerHost & Element,
    onResize: (entries: readonly ResizeObserverEntry[]) => void,
  ) {
    this._host = host;
    this._onResize = onResize;
    host.addController(this);
  }

  hostConnected(): void {
    this._connected = true;
    this._observer ??= new ResizeObserver((entries) => {
      this._onResize(entries);
    });
    this._observer.observe(this._host);
    for (const target of this._targets) {
      this._observer.observe(target);
    }
  }

  hostDisconnected(): void {
    this._connected = false;
    this._observer?.disconnect();
  }

  /**
   * Also watch `target`, such as a box in the host's shadow root, with the same callback.
   * It is watched again after a re-attach, so call this once per element.
   */
  observe(target: Element): void {
    this._targets.add(target);
    // A detached host still updates; watching starts again when it re-attaches.
    if (this._connected) {
      this._observer?.observe(target);
    }
  }

  /**
   * Watch exactly `targets` beside the host, dropping any other, those given to {@link observe}
   * too. Each is observed afresh, so the callback reports it once even when its size has not
   * changed.
   */
  track(targets: Iterable<Element>): void {
    for (const target of this._targets) {
      this._observer?.unobserve(target);
    }
    this._targets.clear();
    for (const target of targets) {
      this.observe(target);
    }
  }
}
