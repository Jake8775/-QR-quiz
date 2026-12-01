import { z } from "zod";

// Control characters and <, > are blocked defensively -- control chars
// have no legitimate use in a display name, and <, > are blocked in
// case this value is ever rendered somewhere outside React's own
// auto-escaping. Korean jamo/syllables and emoji are all well above
// 0x7F, so this never rejects a normal nickname.
const FORBIDDEN_NICKNAME_CHARS = /[\u0000-\u001F\u007F<>]/;

export const nicknameSchema = z
  .string()
  .trim()
  .min(2, "닉네임은 2자 이상으로 입력해주세요")
  .max(15, "닉네임은 15자 이하로 입력해주세요")
  .refine(
    (v) => !FORBIDDEN_NICKNAME_CHARS.test(v),
    "닉네임에 사용할 수 없는 문자가 포함되어 있습니다",
  );

export const joinRoomSchema = z.object({
  nickname: nicknameSchema,
});

export type JoinRoomInput = z.infer<typeof joinRoomSchema>;
