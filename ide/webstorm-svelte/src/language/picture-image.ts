const DATA_URI = /^data:([^;,]+)(;base64)?,(.*)$/su;
const PNG_MIME = "image/png";
const SVG_MIME = "image/svg+xml";
const NAMESPACES = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';

function framedPicture({ dataUri, background }: { dataUri: string; background: string | undefined }) {
  const backdrop = background === undefined ? "" : `<rect width="1" height="1" fill="${background}"/>`;
  return `<svg ${NAMESPACES} viewBox="0 0 1 1">${backdrop}<image width="1" height="1" xlink:href="${dataUri}"/></svg>`;
}

/**
 * The image a data URI holds, in a form the IDE draws: a PNG as it is, an SVG as its source, and any other raster
 * format (JPEG, GIF, WebP, BMP) wrapped in an SVG that embeds it; with a `background` the picture is always
 * wrapped, on that color. Undefined for a URI that is not a data URI.
 */
export function imageOfDataUri({ dataUri, background }: { dataUri: string; background?: string | undefined }) {
  const [, mime, base64Marker, payload] = DATA_URI.exec(dataUri) ?? [];
  const isNotDataUri = mime === undefined || payload === undefined;
  if (isNotDataUri) {
    return undefined;
  }

  const isFramed = background !== undefined;
  const isBase64 = base64Marker !== undefined;
  const isPng = mime === PNG_MIME && isBase64;
  if (isPng && !isFramed) {
    return { png: payload };
  }

  const isSvg = mime === SVG_MIME;
  if (isSvg && !isFramed) {
    return { svg: isBase64 ? Buffer.from(payload, "base64").toString("utf8") : decodeURIComponent(payload) };
  }

  return {
    svg: framedPicture({
      dataUri,
      background
    })
  };
}
