import '@testing-library/jest-dom/vitest';

// jsdom's Blob (and so File) lacks text(), which the app uses to read picked
// files. Provide it through FileReader, which jsdom does implement.
if (typeof Blob.prototype.text !== 'function') {
  Blob.prototype.text = function text(this: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(this);
    });
  };
}
