export enum AppTab {
  ProductExtract = 'ProductExtract',
  AdComposite = 'AdComposite',
  ProductPhoto = 'ProductPhoto',
  TravelOnline = 'TravelOnline',
  Avatar = 'Avatar',
  TextToImage = 'TextToImage',
  EditImage = 'EditImage',
  ImageToPrompt = 'ImageToPrompt',
  TextToSpeech = 'TextToSpeech',
  PosterCreator = 'PosterCreator',
}

export type AspectRatio = '1:1' | '4:3' | '16:9' | '9:16' | '4:5';

export interface PreviewState {
  url: string | null;
  type: 'image' | 'audio';
}

export interface GeneratedMedia {
  id: string;
  url: string;
  type: 'image' | 'audio';
}
