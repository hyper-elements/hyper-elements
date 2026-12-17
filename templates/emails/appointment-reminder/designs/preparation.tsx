
import AppointmentReminder from "../template";

export const meta = {
  label: "Appointment with preparation instructions",
};

export default function Preparation() {
  return (
    <AppointmentReminder
      customer="Jordan Lee"
      service="First Consultation"
      provider="Dr. Emily Carter"
      date="February 12"
      time="02:00 PM"
      location="Wellness Care Center"
      instructions="Please bring your previous medical reports, a valid ID and your insurance details. Arrive 15 minutes before your scheduled appointment."
      confirmLink="https://orbit.example/appointments/confirm/456"
      rescheduleLink="https://orbit.example/appointments/reschedule/456"
      cancelLink="https://orbit.example/appointments/cancel/456"
    />
  );
}
