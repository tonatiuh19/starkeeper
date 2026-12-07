import { describe, expect, it } from "vitest";
import { otpEmailSubject, renderStationEmail } from "./index";

describe("station email", () => {
  it("renders the sign-in code once so it can be copied", () => {
    const message = renderStationEmail({
      eyebrow: "Sign in",
      title: "Your code is ready.",
      paragraphs: ["Use this code to open the station. It expires in 10 minutes."],
      code: "482913",
      footnote: "Check your spam folder if this message is not in your inbox.",
    });
    expect(message.html).toContain("#FBF8F4");
    expect(message.html).toContain("#754E32");
    expect(message.html).toContain("#C99A62");
    expect(message.html.match(/482913/g)).toHaveLength(1);
    expect(message.html).not.toContain("font:700 26px");
    expect(message.html).toContain("user-select:all");
    expect(message.html).toContain("Select the code to copy it.");
    expect(message.text.startsWith("482913")).toBe(true);
    expect(otpEmailSubject("482913")).toBe("482913 is your StarKeeper sign-in code");
    expect(message.html).not.toContain("\u2014");
    expect(message.text).not.toContain("\u2014");
  });

  it("escapes customer text in reminder copy", () => {
    const message = renderStationEmail({
      eyebrow: "Reminder",
      title: "A visit detail is due.",
      paragraphs: ["Hello <Ada>, your registration renewal reminder is due on 2026-11-30."],
      footnote: "This is a reminder from your station. It is not an official Smog Check result.",
    });
    expect(message.html).toContain("Hello &lt;Ada&gt;");
    expect(message.html).not.toContain("<Ada>");
  });
});