import {
  Button,
  Column,
  Email,
  Heading,
  Image,
  LineBreak,
  Link,
  Text,
  prop,
  token,
} from "@hyper-elements/react";
import { template } from "@hyper-elements/react/template";
import { Fragment } from "react";
import { lint } from "@hyper-elements/lint";
import type { Brand } from "../../_brand";
import { brand } from "../../_brands/orbit";

export const meta = {
  author: "fabrohit03",
};

const MONTH_DAY =
  "^(January|February|March|April|May|June|July|August|September|October|November|December) ([1-9]|[12][0-9]|3[01])$";

const TIME = "^(1[0-2]|[1-9]):[0-5][0-9] (AM|PM)$";

const fields = {
  customer: prop.text({
    label: "Customer name",
    guidance: "The customer's full name, as it should appear in the greeting.",
    required: true,
    maxLength: 60,
  }),

  service: prop.text({
    label: "Appointment service",
    guidance: "The service or reason for the appointment: Dental Checkup.",
    required: true,
    maxLength: 80,
  }),

  provider: prop.text({
    label: "Service provider",
    guidance: "The name of the person or professional providing the service.",
    required: true,
    maxLength: 60,
  }),

  date: prop.text({
    label: "Appointment date",
    guidance: "The full month and day, without a year or weekday: January 20.",
    required: true,
    pattern: MONTH_DAY,
  }),

  time: prop.text({
    label: "Appointment time",
    guidance:
      "The appointment time in 12-hour format without a leading zero: 2:00 PM.",
    required: true,
    pattern: TIME,
  }),

  location: prop.text({
    label: "Appointment location",
    guidance:
      "The name or address of the place where the appointment takes place.",
    required: true,
    maxLength: 120,
  }),

  instructions: prop.text({
    label: "Preparation instructions",
    guidance:
      "Optional information the customer should know before arriving, such as documents to bring or when to arrive.",
    maxLength: 500,
  }),

  confirmLink: prop.link({
    label: "Confirmation link",
    guidance: "The page where the customer confirms the appointment.",
    required: true,
  }),

  rescheduleLink: prop.link({
    label: "Reschedule link",
    guidance:
      "The page where the customer can choose a different appointment time.",
    required: true,
  }),

  cancelLink: prop.link({
    label: "Cancellation link",
    guidance: "Optional page where the customer can cancel the appointment.",
  }),
};

/** What was written on each line, without blank lines before the first or after the last. */
const lines = (text: string) => text.trim().split(/\r\n|\r|\n/);

export function appointmentReminder(brand: Brand) {
  const small = {
    fontSize: token("fontSizes.small"),
    color: token("colors.muted"),
  } as const;

  return template({
    id: "emails.AppointmentReminder",
    version: "1.0.0",
    label: "Appointment reminder",
    description:
      "A reminder with prominent appointment date and time, service details, and links to confirm or reschedule",

    root: "Email",
    fields,

    rules: {
      plugins: { lint: lint({ kind: "transactional" }) },
      require: {
        lint: [
          "preview-text",
          "link-text",
          "alt-text",
          "contrast",
          "text-size",
          "lang",
        ],
        core: ["layout/overflow"],
      },
      links: {
        domains: [...brand.links.domains],
      },
    },

    example: {
      customer: "Alex Morgan",
      service: "Dental Checkup",
      provider: "Dr. Sarah Wilson",
      date: "January 20",
      time: "10:30 AM",
      location: "Bright Smile Dental Clinic",
      instructions: "Please arrive 10 minutes early.",
      confirmLink: `${brand.links.site}/appointments/confirm/123`,
      rescheduleLink: `${brand.links.site}/appointments/reschedule/123`,
      cancelLink: `${brand.links.site}/appointments/cancel/123`,
    },

    render: (v) => (
      <Email
        width={560}
        title={`Appointment reminder from ${brand.name}`}
        previewText={`Your ${v.service} appointment is on ${v.date} at ${v.time}.`}
        lang={brand.lang ?? "en"}
        dir={brand.dir}
        theme={brand.theme}
        fonts={brand.fonts}
        style={{
          backgroundColor: token("colors.surface"),
          fontSize: token("fontSizes.body"),
          lineHeight: token("lineHeights.body"),
        }}
      >
        <Column
          style={{
            padding: [token("spacing.xl"), token("spacing.md"), token("spacing.lg")],
            gap: token("spacing.lg"),
          }}
        >
          {/* Brand logo */}
          <Column style={{ alignItems: "center" }}>
            <Image
              src={{
                src: brand.logo.src,
                width: brand.logo.width,
                height: brand.logo.height,
              }}
              alt={brand.logo.alt}
              style={{ width: 150 }}
            />
          </Column>

          <Column
            style={{
              backgroundColor: token("colors.background"),
              borderRadius: token("radii.md"),
              border: {
                width: 1,
                style: "solid",
                color: token("colors.border"),
              },
            }}
          >
            {/* Appointment date and time, on the brand's color */}
            <Column
              style={{
                backgroundColor: token("colors.primary"),
                color: token("colors.primaryForeground"),
                padding: [token("spacing.xl"), token("spacing.xl"), token("spacing.lg")],
                gap: token("spacing.sm"),
                borderRadius: {
                  topLeft: token("radii.md"),
                  topRight: token("radii.md"),
                },
                mobile: { padding: [token("spacing.lg"), token("spacing.md")] },
              }}
            >
              <Text
                style={{
                  fontSize: token("fontSizes.small"),
                  fontWeight: 700,
                  letterSpacing: 1.5,
                  textTransform: "uppercase",
                  color: token("colors.primaryForeground"),
                }}
              >
                Appointment reminder
              </Text>

              <Heading
                level={1}
                field="date"
                style={{ color: token("colors.primaryForeground") }}
              >
                {v.date}
              </Heading>

              <Text
                field="time"
                style={{
                  fontSize: 24,
                  fontWeight: 700,
                  lineHeight: 1.25,
                  color: token("colors.primaryForeground"),
                }}
              >
                {v.time}
              </Text>
            </Column>

            <Column
              style={{
                padding: token("spacing.xl"),
                gap: token("spacing.md"),
                mobile: { padding: [token("spacing.lg"), token("spacing.md")] },
              }}
            >
              {/* Greeting */}
              <Text field="customer">Hello {v.customer},</Text>

              <Text>Here are the details of your upcoming appointment.</Text>

              {/* Appointment details */}
              <Column
                style={{
                  backgroundColor: token("colors.surface"),
                  borderRadius: token("radii.sm"),
                  padding: token("spacing.md"),
                  gap: token("spacing.sm"),
                }}
              >
                <Heading level={2} field="service">
                  {v.service}
                </Heading>

                <Column>
                  <Text style={small}>Provider</Text>
                  <Text field="provider">{v.provider}</Text>
                </Column>

                <Column>
                  <Text style={small}>Location</Text>
                  <Text field="location">{v.location}</Text>
                </Column>
              </Column>

              {/* Confirmation button */}
              <Button
                field="confirmLink"
                href={v.confirmLink}
                style={{
                  borderRadius: token("radii.sm"),
                  padding: [token("spacing.sm"), token("spacing.lg")],
                }}
              >
                Confirm appointment
              </Button>

              {/* Optional preparation instructions */}
              {v.instructions?.trim() && (
                <Column
                  style={{
                    gap: token("spacing.xs"),
                    padding: [token("spacing.sm"), 0, 0],
                  }}
                >
                  <Text style={{ fontWeight: 700 }}>Before your visit</Text>

                  <Text field="instructions">
                    {lines(v.instructions).map((line, i) => (
                      <Fragment key={i}>
                        {i > 0 && <LineBreak />}
                        {line}
                      </Fragment>
                    ))}
                  </Text>
                </Column>
              )}

              {/* Appointment management links */}
              <Text style={{ color: token("colors.muted") }}>
                Need to make a change?{" "}
                <Link field="rescheduleLink" href={v.rescheduleLink}>
                  Reschedule your appointment
                </Link>
                {v.cancelLink && (
                  <>
                    {" or "}
                    <Link field="cancelLink" href={v.cancelLink}>
                      cancel the appointment
                    </Link>
                  </>
                )}
                .
              </Text>
            </Column>
          </Column>

          {/* Footer */}
          <Column style={{ gap: token("spacing.xs") }}>
            <Text style={{ ...small, textAlign: "center" }}>
              {brand.address
                ? `${brand.name} \u00B7 ${brand.address}`
                : brand.name}
            </Text>

            <Text style={{ ...small, textAlign: "center" }}>
              <Link href={`${brand.links.site}/`}>Visit {brand.name}</Link>
              {" \u00B7 "}
              <Link href={brand.links.help}>Get help from {brand.name}</Link>
            </Text>
          </Column>
        </Column>
      </Email>
    ),
  });
}

export default appointmentReminder(brand);
