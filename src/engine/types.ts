/** What every model offers the app: a whole-clip transcribe and a live stream. */
export interface StreamUpdate {
  /** text that will not change any more */
  final: string;
  /** a guess for the speech after `final`, replaced on the next update */
  partial: string;
}

export interface StreamSession {
  feed(samples: Float32Array): Promise<StreamUpdate>;
  finish(): Promise<StreamUpdate>;
}

export interface Recognizer {
  transcribe(audio: Float32Array): Promise<string>;
  stream(): StreamSession;
  dispose(): Promise<void>;
}

export interface ModelInfo {
  id: string;
  label: string;
  params: string;
  download: string;
  /** native: the model reads chunks as they arrive; segmented: whole utterances, cut at pauses */
  streaming: 'native' | 'segmented';
  languages: string;
  license: string;
  url: string;
}
