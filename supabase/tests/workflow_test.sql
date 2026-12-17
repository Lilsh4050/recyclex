-- End-to-end rules test. Run after local_stub.sql and the migrations.
\set ON_ERROR_STOP on
create function public.ok(cond boolean, label text) returns void language plpgsql as
$$ begin if cond is not true then raise exception 'FAIL: %', label; end if; raise notice 'PASS: %', label; end $$;
create function public.fails(q text, label text) returns void language plpgsql as
$$ begin
  begin execute q; exception when others then raise notice 'PASS: % (%)', label, sqlerrm; return; end;
  raise exception 'FAIL: %', label;
end $$;
grant execute on function public.ok, public.fails to authenticated;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000001','cust@t.test',now(),'{"role":"customer"}'),
 ('00000000-0000-0000-0000-000000000002','cust2@t.test',now(),'{"role":"platform_admin"}'),
 ('00000000-0000-0000-0000-000000000003','a@t.test',now(),'{"role":"center_admin"}'),
 ('00000000-0000-0000-0000-000000000004','b@t.test',now(),'{"role":"center_admin"}'),
 ('00000000-0000-0000-0000-000000000005','tech@t.test',now(),'{}'),
 ('00000000-0000-0000-0000-000000000009','boss@t.test',now(),'{}');
select ok((select role = 'customer' from profiles where id = '00000000-0000-0000-0000-000000000002'), 'sign-up cannot grant platform admin');
update profiles set role = 'platform_admin' where id = '00000000-0000-0000-0000-000000000009';

set role authenticated;
set test.uid = '00000000-0000-0000-0000-000000000003';
select register_center('Center A','9000000001','Addr A','302001','{302001}','{Washing Machine}') as a \gset
set test.uid = '00000000-0000-0000-0000-000000000004';
select register_center('Center B','9000000002','Addr B','302001','{302001}','{Washing Machine}') as b \gset
set test.uid = '00000000-0000-0000-0000-000000000009';
select fails(format('select verify_center(%L,''verified'')', :'a'), 'admin needs the second sign-in step');
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000009","aal":"aal2"}';
select verify_center(:'a','verified'), verify_center(:'b','verified');
reset request.jwt.claims;

set test.uid = '00000000-0000-0000-0000-000000000001';
select ((current_date + 2) + time '11:00') at time zone 'Asia/Kolkata' as t \gset
select submit_request('Washing Machine','BrandX',null,3,'Machine does not start at all','Jagatpura','302001',
  :'t', :'t'::timestamptz + interval '2 hours','normal','Cust','9999999999','cust@t.test','12 Test Street') as r \gset
select submit_request('Washing Machine','BrandX',null,3,'Second request for overlap','Jagatpura','302001',
  :'t', :'t'::timestamptz + interval '2 hours','normal','Cust','9999999999','cust@t.test','12 Test Street') as r2 \gset

set test.uid = '00000000-0000-0000-0000-000000000003';
select ok((select count(*) = 2 from repair_requests), 'eligible center receives requests');
select ok((select count(*) = 0 from request_private), 'contact details hidden before selection');
select submit_quotation(:'r',500,100,:'t',60,null,null);
select submit_quotation(:'r2',500,100,:'t',60,null,null);
set test.uid = '00000000-0000-0000-0000-000000000004';
select submit_quotation(:'r',450,100,:'t',60,null,null);
select ok((select count(*) = 1 from service_quotations), 'center cannot see a rival quotation');

set test.uid = '00000000-0000-0000-0000-000000000002';
select ok((select count(*) = 0 from repair_requests), 'other customer sees nothing');

set test.uid = '00000000-0000-0000-0000-000000000001';
select id as qa from service_quotations where request_id = :'r' and center_id = :'a' \gset
select id as qb from service_quotations where request_id = :'r' and center_id = :'b' \gset
select id as qa2 from service_quotations where request_id = :'r2' \gset
select select_quotation(:'qa');
select fails(format('select select_quotation(%L)', :'qb'), 'second selection rejected');
select fails(format('update repair_requests set selected_center_id = %L', :'b'), 'direct table writes blocked');
select select_quotation(:'qa2');

set test.uid = '00000000-0000-0000-0000-000000000004';
select ok((select count(*) = 0 from repair_requests where id = :'r'), 'losing center loses access');

set test.uid = '00000000-0000-0000-0000-000000000003';
select ok((select count(*) = 2 from request_private), 'selected center sees contact details');
select add_technician('tech@t.test','Rahul','9000000003','{Washing Machine}','09:00','18:00','{1,2,3,4,5,6,7}');
set test.uid = '00000000-0000-0000-0000-000000000005';
select ok(accept_technician_invite((select id from my_technician_invites())), 'invited technician is linked');
set test.uid = '00000000-0000-0000-0000-000000000003';
select id as tech from technicians \gset
select assign_technician(:'r', :'tech');
select fails(format('select assign_technician(%L,%L)', :'r2', :'tech'), 'overlapping job rejected');

set test.uid = '00000000-0000-0000-0000-000000000001';
select code as otp from job_otps where request_id = :'r' \gset
set test.uid = '00000000-0000-0000-0000-000000000005';
select ok((select count(*) = 1 from repair_requests), 'technician sees only the assigned job');
select ok((select count(*) = 0 from job_otps), 'technician cannot read the code');
select fails(format('select update_job(%L,''completed'',null,1)', :'r'), 'status steps cannot be skipped');
select update_job(:'r','on_the_way');
select ok(not update_job(:'r','work_started','wrong'), 'wrong code rejected');
select ok(update_job(:'r','work_started',:'otp'), 'right code starts work');
select fails(format('select update_job(%L,''completed'',null,900)', :'r'), 'unapproved extra cost rejected');
select request_extra_cost(:'r',300,'Motor part');
set test.uid = '00000000-0000-0000-0000-000000000001';
select id as ca from cost_approvals \gset
select answer_extra_cost(:'ca', true);
set test.uid = '00000000-0000-0000-0000-000000000005';
set test.uid = '00000000-0000-0000-0000-000000000001';
select done_code as done from job_otps where request_id = :'r' \gset
set test.uid = '00000000-0000-0000-0000-000000000005';
select ok(not update_job(:'r','completed','wrong',900), 'wrong completion code rejected');
select ok(update_job(:'r','completed',:'done',900,'Motor replaced'), 'job completed with approved cost and code');
set test.uid = '00000000-0000-0000-0000-000000000001';
select submit_rating(:'r',5,4,'Good');
select fails(format('select submit_rating(%L,1,1,null)', :'r'), 'duplicate rating rejected');
select ok((select average = 4 and reviews = 1 from center_rating(:'a')), 'rating average comes from records');
select fails('select notify(auth.uid(), null, ''x'')', 'internal function not callable');
reset role;
\echo ALL TESTS COMPLETED
