/** brotli (foliojs): pure-JS decoder, used when the browser can't decompress Brotli natively. */
declare module "brotli/decompress" {
  const decompress: (input: Uint8Array, outputSize?: number) => Uint8Array;
  export default decompress;
}
