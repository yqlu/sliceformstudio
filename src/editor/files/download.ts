export function download(name: string, content: BlobPart): void {
  const link = document.createElement('a');
  // A type that some browser knows better would get an ending of its own.
  link.href = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
  link.download = name;
  link.click();
  // Some browsers only start to read it later.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
