import { hasRoomLabels, ROOM_LABEL_CREDIT } from '../lib/roomLabels';

/** The source asks for a credit and link wherever its names are shown. */
export function RoomLabelCredit({ map }: { map: string | null | undefined }) {
  return hasRoomLabels(map)
    ? <a href={ROOM_LABEL_CREDIT.url} target="_blank" rel="noreferrer">{ROOM_LABEL_CREDIT.text}</a> : null;
}
