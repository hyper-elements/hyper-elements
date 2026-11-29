import React from "react";
import { describe, expect, it } from "vitest";
import { Email, Document, Form, Page, render, validate } from "./index";
import { fromDesign, toDesign } from "../builder";

describe("<Form>", () => {
  it("renders semantic HTML form on a Page with wrapped labels, inputs, and submit button", async () => {
    const template = (
      <Page title="Contact">
        <Form
          id="contact-form"
          action="https://api.example.com/submit"
          method="POST"
          fields={[
            { name: "fullname", label: "Full Name", type: "text", required: true, placeholder: "John Doe" },
            { name: "email", label: "Work Email", type: "email", required: true, placeholder: "john@example.com" },
            { name: "role", label: "Role", type: "dropdown", options: ["Developer", "Designer", "Manager"] },
            { name: "message", label: "Message", type: "textarea", placeholder: "Write here..." },
            { name: "subscribe", label: "Subscribe to newsletter", type: "checkbox", value: "yes", checked: true },
            { name: "interests", label: "Interests", type: "checkbox", options: ["News", "Updates"] },
            { name: "phone", label: "Phone", type: "phone" },
            { name: "token", type: "hidden", value: "secret123" },
          ]}
          buttonText="Send Feedback"
          fieldStyle={{ backgroundColor: "#f5f5f5", padding: { top: 8, right: 12, bottom: 8, left: 12 }, borderRadius: 4 }}
          labelStyle={{ color: "#333333", fontSize: 14 }}
          buttonStyle={{ backgroundColor: "#0070f3", color: "#ffffff", padding: { top: 10, right: 20, bottom: 10, left: 20 }, borderRadius: 6, hover: { backgroundColor: "#0051b3" } }}
          style={{ width: 500, gap: 16 }}
        />
      </Page>
    );

    const { html, diagnostics } = await render(template);
    expect(diagnostics).toEqual([]);
    expect(html).toContain('<form id="contact-form"');
    expect(html).toContain('action="https://api.example.com/submit"');
    expect(html).toContain('method="POST"');

    // Labels wrap controls without requiring id/for
    expect(html).toMatch(/<label[^>]*><span[^>]*>Full Name<\/span><input type="text" name="fullname" placeholder="John Doe" required/);
    expect(html).toMatch(/<label[^>]*><span[^>]*>Work Email<\/span><input type="email" name="email" placeholder="john@example.com" required/);

    expect(html).toContain('<select name="role"');
    expect(html).toContain('<option value="Developer">Developer</option>');
    expect(html).toContain('<option value="Designer">Designer</option>');

    expect(html).toContain('<textarea name="message" placeholder="Write here..."');

    // Single checkbox with custom value + checked, and checkbox group
    expect(html).toContain('<input type="checkbox" name="subscribe" value="yes" checked');
    expect(html).toContain('<input type="checkbox" name="interests" value="News"');
    expect(html).toContain('<input type="checkbox" name="interests" value="Updates"');

    expect(html).toContain('type="tel" name="phone"');
    expect(html).toContain('type="hidden" name="token" value="secret123"');

    // Submit button
    expect(html).toContain('<button type="submit"');
    expect(html).toContain("Send Feedback</button>");
  });

  it("supports { href, target } for action", async () => {
    const template = (
      <Page>
        <Form
          action={{ href: "https://example.com/api", target: "_blank" }}
          fields={[{ name: "q", label: "Search" }]}
        />
      </Page>
    );

    const { html } = await render(template);
    expect(html).toContain('action="https://example.com/api"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("omits label when showLabel is false", async () => {
    const template = (
      <Page>
        <Form
          action="https://example.com"
          fields={[{ name: "email", label: "Email", showLabel: false, placeholder: "Your email" }]}
        />
      </Page>
    );

    const { html } = await render(template);
    expect(html).not.toContain("<label");
    expect(html).toContain('placeholder="Your email"');
  });

  it("warns when a password field is used on a GET form", () => {
    const template = (
      <Page>
        <Form
          action="https://example.com/login"
          fields={[{ name: "pwd", label: "Password", type: "password" }]}
        />
      </Page>
    );

    const { diagnostics } = validate(template);
    expect(diagnostics.some((d) => d.code === "form/password-get" && d.severity === "warning")).toBe(true);
  });

  it("rejects Form in an Email root with a target/unsupported error", async () => {
    const template = (
      <Email>
        <Form action="https://example.com" fields={[{ name: "email" }]} />
      </Email>
    );

    await expect(render(template)).rejects.toThrow(/target\/unsupported|can't be rendered to email/);
  });

  it("rejects Form in a Document root with a diagnostic error", () => {
    const template = (
      <Document>
        <Form action="https://example.com" fields={[{ name: "email" }]} />
      </Document>
    );

    const { diagnostics } = validate(template);
    expect(diagnostics.some((d) => d.code === "element/not-supported" || d.message.includes("Page"))).toBe(true);
  });

  it("reads and renders an editor-saved Form design JSON (FormValues)", async () => {
    const editorDesign = {
      body: {
        rows: [
          {
            cells: [1],
            columns: [
              {
                contents: [
                  {
                    type: "form",
                    values: {
                      formAlign: "center",
                      formWidth: { autoWidth: false, width: "480px" },
                      fieldDistance: "14px",
                      action: { url: "https://api.example.com/leads", method: "POST", target: "_blank" },
                      fields: [
                        null,
                        { name: "phone", label: "Phone", type: "tel", show_label: true, placeholder_text: "555-0100" },
                        { name: "dept", label: "Department", type: "dropdown", show_label: false, options: "Sales\nSupport" },
                        { name: "topics", label: "Topics", type: "checkbox", show_label: true, options: "Updates\nEvents" },
                        { name: "age", label: "Age", type: "number", show_label: true },
                        { name: "utm", type: "hidden", value: "spring" },
                      ],
                      fieldBackgroundColor: "#F9FAFB",
                      fieldColor: "#111827",
                      labelColor: "#374151",
                      buttonText: "Join Waitlist",
                      buttonColors: {
                        color: "#FFFFFF",
                        backgroundColor: "#2563EB",
                        hoverColor: "#FFFFFF",
                        hoverBackgroundColor: "#1D4ED8",
                      },
                      containerPadding: "10px",
                    },
                  },
                ],
                values: {},
              },
            ],
            values: {},
          },
        ],
        values: {},
      },
    };

    const { element } = fromDesign(editorDesign, { displayMode: "web" });
    const { html } = await render(element);

    expect(html).toContain('action="https://api.example.com/leads"');
    expect(html).toContain('method="POST"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('type="tel" name="phone"');
    expect(html).toContain('placeholder="555-0100"');
    expect(html).toContain('<select name="dept"');
    expect(html).toContain('<option value="Sales">Sales</option>');
    expect(html).toContain('<option value="Support">Support</option>');
    expect(html).toContain('<input type="checkbox" name="topics" value="Updates"');
    expect(html).toContain('<input type="checkbox" name="topics" value="Events"');
    expect(html).toContain('type="text" name="age"');
    expect(html).toContain('type="hidden" name="utm" value="spring"');
    expect(html).toContain("Join Waitlist</button>");
    expect(html).toContain("background-color:#2563eb");
    expect(html).toContain("background-color:#f9fafb");
  });

  it("round-trips Form through toDesign and fromDesign", async () => {
    const template = (
      <Page>
        <Form
          action={{ href: "https://example.com/submit", target: "_blank" }}
          method="POST"
          fields={[
            { name: "phone", label: "Phone", type: "phone", placeholder: "555-1234" },
            { name: "role", label: "Role", type: "dropdown", options: ["Dev", "Ops"], showLabel: false },
          ]}
          buttonText="Submit Now"
          fieldStyle={{ backgroundColor: "#f0f0f0" }}
          labelStyle={{ color: "#222222" }}
          buttonStyle={{ backgroundColor: "#111111", color: "#ffffff", hover: { backgroundColor: "#333333" } }}
          style={{ width: 420, gap: 20, alignSelf: "center" }}
        />
      </Page>
    );

    const { design } = toDesign(template);
    const formContent = design.body.rows[0].columns[0].contents.find((c: any) => c.type === "form");
    expect(formContent).toBeDefined();
    expect(formContent.values.action).toEqual({ url: "https://example.com/submit", method: "POST", target: "_blank" });
    expect(formContent.values.fields[0].type).toBe("tel");
    expect(formContent.values.fields[0].placeholder_text).toBe("555-1234");
    expect(formContent.values.fields[1].show_label).toBe(false);
    expect(formContent.values.fields[1].options).toBe("Dev\nOps");
    expect(formContent.values.buttonColors).toMatchObject({ backgroundColor: "#111111", color: "#ffffff", hoverBackgroundColor: "#333333" });

    const { element } = fromDesign(design, { displayMode: "web" });
    const { html } = await render(element);
    expect(html).toContain('action="https://example.com/submit"');
    expect(html).toContain('method="POST"');
    expect(html).toContain('type="tel" name="phone"');
    expect(html).toContain("Submit Now</button>");
  });
});
