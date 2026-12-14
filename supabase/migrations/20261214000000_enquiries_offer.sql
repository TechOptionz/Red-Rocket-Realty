-- The buyer guide's offer form (expression of interest) now emails the listing agents and the directors, and is logged
-- like the other forms. Allow 'offer' in the form column. An offer on a property not listed with us is logged with
-- listing = 'unlisted' and the address the visitor typed in fields.

alter table public.enquiries drop constraint if exists enquiries_form_check;
alter table public.enquiries add constraint enquiries_form_check
  check (form in ('property', 'offer', 'appraisal', 'contact', 'maintenance', 'management'));
