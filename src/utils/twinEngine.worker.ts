import { searchEngineMove, type EngineSettings } from './twinEngine';

export interface EngineRequest {
  id: number;
  fen: string;
  settings: EngineSettings;
}

self.onmessage = (event: MessageEvent<EngineRequest>) => {
  const { id, fen, settings } = event.data;
  self.postMessage({ id, choice: searchEngineMove(fen, settings) });
};
