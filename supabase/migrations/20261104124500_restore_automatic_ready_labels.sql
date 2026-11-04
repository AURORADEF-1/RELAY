-- Restore the original READY workflow: entering READY with a bin location
-- automatically queues the ticket's labels through the existing trigger function.
drop trigger if exists queue_ready_ticket_label on public.tickets;

create trigger queue_ready_ticket_label
after insert or update of status, bin_location on public.tickets
for each row
execute function public.queue_ready_ticket_label();

comment on function public.queue_ready_ticket_label() is
  'Queues labels automatically when a ticket enters READY after its collection bin is available.';
