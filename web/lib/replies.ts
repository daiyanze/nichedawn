/** The reply a request for a correction or a removal gets, ready to be changed before it goes out. In the language the form was sent in. No DOM. */
import type { AdminRequest, AdminWin } from "../../src/me";

export type Outcome = "remove" | "correct" | "decline";

export function replyFor(r: Pick<AdminRequest, "name" | "lang">, act: Outcome): string {
  const n = `“${r.name}”`;
  if (r.lang === "zh") {
    return `你好，\n\n${act === "remove" ? `${n}已经从 Nichedawn 移除，以后的每日扫描也会跳过它。它的页面和搜索结果在一小时内消失，其他列表在下一次每日更新后消失。`
      : act === "correct" ? `${n}在 Nichedawn 上的条目已经更正，最晚一小时后能看到。`
      : `我们没能确认你是${n}的发布者，所以这次没有改动。请用商店页面上显示的联系邮箱再提交一次。`}\n\nNichedawn`;
  }
  return `Hello,\n\n${act === "remove" ? `${n} has been taken off Nichedawn, and the daily scan leaves it out from now on. Its page and search results are gone within the hour, the other lists after the next daily update.`
    : act === "correct" ? `The entry of ${n} on Nichedawn has been corrected. You will see it within the hour.`
    : `We could not tell that you publish ${n}, so nothing was changed. Please send the form again with the contact address shown on its store page.`}\n\nNichedawn`;
}

/** The same for an extension sent in for the Wins page. Taking one down (down) has no ready words: only we know why. */
export function winReplyFor(w: Pick<AdminWin, "name" | "lang">, act: "show" | "decline", down: boolean): string {
  if (down) return "";
  const n = `“${w.name}”`;
  if (w.lang === "zh") return `你好，\n\n${act === "show" ? `${n}已经展示在成果页上，附有商店页面和你网站的链接。想撤下的话，随时可以在同一页操作。` : `我们没能确认${n}是你发布的，所以这次没有展示。请用商店页面上显示的联系邮箱登录后再提交一次，或告诉我们怎么确认。`}\n\nNichedawn`;
  return `Hello,\n\n${act === "show" ? `${n} is on the Wins page now, with links to its store page and to your site if you gave one. You can take it down on that page at any time.` : `We could not tell that you publish ${n}, so it is not shown. Please send it in again logged in with the contact address of its store page, or tell us how we can see that it is yours.`}\n\nNichedawn`;
}
