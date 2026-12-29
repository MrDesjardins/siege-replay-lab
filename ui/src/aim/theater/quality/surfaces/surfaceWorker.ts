/** One surface per message; see warm.ts. */
import { surface, type SurfaceName } from './textures.ts';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<SurfaceName>) => void;
  postMessage(message: unknown, transfer: ArrayBuffer[]): void;
};

scope.onmessage = ({ data: name }) => {
  const made = surface(name);
  // Copies, so this worker's own cache survives the transfer.
  const out = { ...made, albedo: made.albedo.slice(), normal: made.normal.slice() };
  scope.postMessage({ name, surface: out }, [out.albedo.buffer, out.normal.buffer]);
};
