/** What an appointment reminder says for the values it's given: its instructions' lines, and its links' sentence. */
import { render } from "@hyper-elements/react";
import { appointmentReminder } from "../emails/appointment-reminder/template";
import { brand } from "../_brands/orbit";

const reminder = appointmentReminder(brand);
const draw = (values: Record<string, unknown>) => render(reminder.design({ ...reminder.example, ...values } as never));

describe("emails/appointment-reminder", () => {
  it.each(["\n", "\r\n"])("keeps the line breaks of its instructions (%j)", async (newline) => {
    const { html, text } = await draw({ instructions: ["Bring a valid ID.", "Arrive early.", "", "Don't eat for two hours."].join(newline) });
    expect(html).toMatch(/Bring a valid ID\.<br\s*\/?>Arrive early\.<br\s*\/?><br\s*\/?>Don(?:'|&#39;|&#x27;)t eat for two hours\./);
    expect(text).toMatch(/Bring a valid ID\.\nArrive early\.\n+Don't eat for two hours\./);
  });

  it.each([undefined, "", "  \n\t "])("leaves out the heading when the instructions are %j", async (instructions) => {
    const { html, text } = await draw({ instructions });
    expect(html).not.toMatch(/before your visit/i);
    expect(text).not.toMatch(/before your visit/i);
  });

  it("writes its links as one sentence, with and without the cancellation link", async () => {
    const both = await draw({});
    expect(both.html).toContain("cancel the appointment</a>.");
    expect(both.html).not.toContain("Cancel the appointment");
    expect(both.text).toMatch(/Reschedule your appointment\b.* or cancel the appointment\b/);
    const { text } = await draw({ cancelLink: undefined });
    expect(text).not.toMatch(/ or |cancel/i);
  });
});
