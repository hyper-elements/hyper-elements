
import AppointmentReminder from "../template";

export const meta = {
  label: "Standard appointment reminder",
};

export default function Standard() {
  return (
    <AppointmentReminder
      customer="Alex Morgan"
      service="Dental Checkup"
      provider="Dr. Sarah Wilson"
      date="January 20"
      time="10:30 AM"
      location="Bright Smile Dental Clinic"
      confirmLink="https://orbit.example/appointments/confirm/123"
      rescheduleLink="https://orbit.example/appointments/reschedule/123"
    />
  );
}
