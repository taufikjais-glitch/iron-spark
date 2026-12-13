import './ui/styles.css';
import { Game } from './core/Game';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const game = new Game(canvas, ui);
game.start();
(window as unknown as { game: Game }).game = game;

// Offline support / installable PWA (production builds only, so dev always serves fresh code).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // When a new deploy's service worker takes over an open game, reload once so the new version runs.
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {
      /* offline mode is optional: the game still runs without it */
    });
  });
}
