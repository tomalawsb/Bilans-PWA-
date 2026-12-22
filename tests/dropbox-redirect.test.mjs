// Adres powrotny OAuth Dropboxa: z bieżącego adresu aplikacji,
// znormalizowany (bez index.html, slash na końcu katalogu).
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/env.mjs';

const { makeDropboxRedirectUri } = await load('dropbox');

test('GitHub Pages: adres katalogu aplikacji', () => {
  assert.equal(
    makeDropboxRedirectUri({ origin: 'https://tomalawsb.github.io', pathname: '/Bilans-PWA-/' }),
    'https://tomalawsb.github.io/Bilans-PWA-/'
  );
});

test('GitHub Pages z index.html: ten sam adres katalogu', () => {
  assert.equal(
    makeDropboxRedirectUri({ origin: 'https://tomalawsb.github.io', pathname: '/Bilans-PWA-/index.html' }),
    'https://tomalawsb.github.io/Bilans-PWA-/'
  );
});

test('localhost z portem zachowany', () => {
  assert.equal(
    makeDropboxRedirectUri({ origin: 'http://localhost:8000', pathname: '/' }),
    'http://localhost:8000/'
  );
});
