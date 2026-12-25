import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { galleryUrl, openTemplate, templateIn } from '../../../src/editor/files/template.ts';
import { editorStore } from '../../../src/editor/store/editorStore.ts';
import { galleryText } from '../../support/largeDesign.ts';

describe('the address', () => {
  test.each([
    ['?template=girih_ii', 'girih_ii'],
    ['?template=girih_ii&strips=true', 'girih_ii'],
    ['?strips=true', null],
    ['?template=', null],
    ['', null],
  ])('%s asks for %s', (search, name) => {
    expect(templateIn(search)).toBe(name);
  });

  test.each([
    ['girih_ii', 'slfm_files/gallery/girih_ii.slfm'],
    ['Ömer & Söhne?#', 'slfm_files/gallery/%C3%96mer%20%26%20S%C3%B6hne%3F%23.slfm'],
    ['100%25', 'slfm_files/gallery/100%2525.slfm'],
  ])('“%s” is a file in the gallery', (name, url) => {
    expect(galleryUrl(name)).toBe(url);
  });

  test.each([
    '../starter/girih',
    '..',
    '.hidden',
    'a/b',
    'a\\b',
    '/etc/passwd',
    '//evil.example/x',
    'a\nb',
    '',
  ])('%j is none', (name) => {
    expect(galleryUrl(name)).toBeNull();
  });
});

describe('opening a design from the gallery', () => {
  const now = editorStore.getState;
  const respond = (...responses: readonly (Response | Error)[]) => {
    const fetchFile = vi.fn<(url: string) => Promise<Response>>();
    for (const response of responses) {
      if (response instanceof Response) fetchFile.mockResolvedValueOnce(response);
      else fetchFile.mockRejectedValueOnce(response);
    }
    vi.stubGlobal('fetch', fetchFile);
    return fetchFile;
  };
  beforeEach(() => now().open(EMPTY_DESIGN, 'before'));
  afterEach(() => vi.unstubAllGlobals());

  test('shows it under its name', async () => {
    const fetchFile = respond(new Response(galleryText('girih_ii')));
    const opening = openTemplate('girih_ii');
    expect(now().opening).toBe('girih_ii');
    await opening;
    expect(fetchFile).toHaveBeenCalledWith('slfm_files/gallery/girih_ii.slfm');
    expect(now()).toMatchObject({ opening: null, fileName: 'girih_ii', past: [] });
    expect(now().design.groups.length).toBeGreaterThan(0);
  });

  test.each<[string, Response | Error, RegExp]>([
    ['is missing', new Response('', { status: 404 }), /no design called “star” in the gallery/],
    ['is broken', new Response('{"version": 0.3}'), /“star” is damaged/],
    ['is something else', new Response('<!doctype html>'), /“star” isn’t a Sliceform Studio design/],
    ['can’t be sent', new Response('', { status: 500 }), /“star” couldn’t be loaded/],
    ['doesn’t arrive', new TypeError('Failed to fetch'), /“star” couldn’t be loaded/],
  ])('says so if the file %s, and keeps the design', async (_, response, message) => {
    respond(response);
    await openTemplate('star');
    expect(now().notice?.text).toMatch(message);
    expect(now().notice?.tone).toBe('error');
    expect(now()).toMatchObject({ opening: null, fileName: 'before' });
  });

  test('asks the server for nothing if the name leads out of the gallery', async () => {
    const fetchFile = respond();
    await openTemplate('../starter/girih');
    expect(fetchFile).not.toHaveBeenCalled();
    expect(now().notice?.text).toMatch(/no design called/);
  });

  test('doesn’t take the place of a design that was opened in the meantime', async () => {
    respond(new Response(galleryText('girih_ii')));
    const opening = openTemplate('girih_ii');
    now().open(EMPTY_DESIGN, 'faster');
    await opening;
    expect(now().fileName).toBe('faster');
  });
});
