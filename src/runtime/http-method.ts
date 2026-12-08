/** The values of `DownloadOptions.method`, as `chrome.downloads.HttpMethod`. */
export const HttpMethod = {
  GET: "GET",
  POST: "POST"
} as const;

/** One of the values of `HttpMethod`. */
export type HttpMethod = (typeof HttpMethod)[keyof typeof HttpMethod];
