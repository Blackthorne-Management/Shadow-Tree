-- Security advisor: pin pick_audit's search path like every other Tree function.
alter function tree.pick_audit(uuid) set search_path = '';
