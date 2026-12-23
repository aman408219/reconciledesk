/** @type {import('next').NextConfig} */
export default {
  devIndicators: false,
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  serverExternalPackages: ['cloudinary', 'exceljs', 'xlsx'],
  // Files the report routes read at run time, which Vercel would otherwise leave out.
  outputFileTracingIncludes: {
    '/api/reports/**': [
      './node_modules/@sparticuz/chromium/bin/**',
      './node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2',
    ],
  },
};
