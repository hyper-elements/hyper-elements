
import {
  Button,
  Column,
  Email,
  Heading,
  Image,
  Link,
  Text,
  prop,
  token,
} from "@hyper-elements/react";
import { template } from "@hyper-elements/react/template";
import { lint } from "@hyper-elements/lint";
import type { Brand } from "../../_brand";
import { brand } from "../../_brands/orbit";

const fields = {
  customer: prop.text({
    label: "Customer name",
    required: true,
    maxLength: 60,
  }),
  service: prop.text({
    label: "Appointment service",
    required: true,
    maxLength: 80,
  }),
  provider: prop.text({
    label: "Service provider",
    required: true,
    maxLength: 60,
  }),
  date: prop.text({
    label: "Appointment date",
    required: true,
    maxLength: 30,
  }),
  time: prop.text({
    label: "Appointment time",
    required: true,
    maxLength: 30,
  }),
  location: prop.text({
    label: "Appointment location",
    required: true,
    maxLength: 120,
  }),
  instructions: prop.text({
    label: "Preparation instructions",
    maxLength: 500,
  }),
  confirmLink: prop.link({
    label: "Confirmation link",
    required: true,
  }),
  rescheduleLink: prop.link({
    label: "Reschedule link",
    required: true,
  }),
  cancelLink: prop.link({
    label: "Cancellation link",
  }),
};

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
      "A reminder with appointment details and links to confirm, reschedule or cancel",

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
            padding: token("spacing.xl"),
            gap: token("spacing.lg"),
          }}
        >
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

          <Column style={{ gap: token("spacing.sm") }}>
            <Heading level={1}>Your appointment is coming up!</Heading>
            <Text>Hello {v.customer},</Text>
            <Text>
              This is a friendly reminder about your upcoming appointment.
              Please review the details below.
            </Text>
          </Column>

          <Column
            style={{
              backgroundColor: token("colors.background"),
              padding: token("spacing.lg"),
              borderRadius: token("radii.md"),
              gap: token("spacing.md"),
            }}
          >
            <Text style={small}>APPOINTMENT DETAILS</Text>
            <Heading level={2}>{v.service}</Heading>
            <Text>Provider: {v.provider}</Text>
            <Text>Date: {v.date}</Text>
            <Text>Time: {v.time}</Text>
            <Text>Location: {v.location}</Text>

            {v.instructions && (
              <Column style={{ gap: token("spacing.xs") }}>
                <Text style={small}>BEFORE YOUR VISIT</Text>
                <Text>{v.instructions}</Text>
              </Column>
            )}
          </Column>

          <Button
            field="confirmLink"
            href={v.confirmLink}
            style={{
              borderRadius: token("radii.sm"),
              padding: [token("spacing.sm"), token("spacing.lg")],
            }}
          >
            Confirm my appointment
          </Button>

          <Text>
            Need to make a change?{" "}
            <Link field="rescheduleLink" href={v.rescheduleLink}>
              Reschedule your appointment
            </Link>
            {v.cancelLink && (
              <>
                {" or "}
                <Link field="cancelLink" href={v.cancelLink}>
                  cancel it
                </Link>
              </>
            )}
          </Text>

          <Text style={small}>
            Questions?{" "}
            <Link href={brand.links.help}>
              Contact {brand.name} support
            </Link>
          </Text>
        </Column>
      </Email>
    ),
  });
}

export default appointmentReminder(brand);
