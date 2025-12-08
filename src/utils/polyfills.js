/**
 * Browser API Polyfills for Node.js
 * Required for Three.js GLTFExporter to work in Node environment
 */

// FileReader polyfill
if (typeof global.FileReader === 'undefined') {
    global.FileReader = class FileReader {
        constructor() {
            this.result = null;
            this.onload = null;
        }

        readAsDataURL(blob) {
            this.result = `data:${blob.type};base64,${blob.buffer.toString('base64')}`;
            if (this.onload) {
                setTimeout(() => this.onload({ target: this }), 0);
            }
        }

        readAsArrayBuffer(blob) {
            this.result = blob.buffer;
            if (this.onload) {
                setTimeout(() => this.onload({ target: this }), 0);
            }
        }
    };
}

// Blob polyfill
if (typeof global.Blob === 'undefined') {
    global.Blob = class Blob {
        constructor(parts, options = {}) {
            this.buffer = Buffer.concat(parts.map(p => Buffer.from(p)));
            this.type = options.type || '';
        }
    };
}

// atob polyfill (base64 decode)
if (typeof global.atob === 'undefined') {
    global.atob = (str) => Buffer.from(str, 'base64').toString('binary');
}

// btoa polyfill (base64 encode)
if (typeof global.btoa === 'undefined') {
    global.btoa = (str) => Buffer.from(str, 'binary').toString('base64');
}

console.log('✓ Browser API polyfills loaded');
