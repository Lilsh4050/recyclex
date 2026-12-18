# Clicks through a whole repair in all four roles and records every error shown on screen.
import datetime, subprocess
from playwright.sync_api import sync_playwright
U = 'http://127.0.0.1:4000'; problems = []
def sql(q): return subprocess.run(['psql','-h','127.0.0.1','-U','postgres','-d','rx_test','-qtAX','-c',q],capture_output=True,text=True,check=True).stdout.strip()
day = (datetime.date.today() + datetime.timedelta(days=3)).isoformat()
with sync_playwright() as pw:
    br = pw.chromium.launch(args=['--no-proxy-server'])
    def person(name, role):
        pg = br.new_context(viewport={'width':1280,'height':900}).new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: problems.append(f'{name} JS: {e}'))
        pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and problems.append(f'{name} console: {m.text[:160]}'))
        pg.on('dialog', lambda d: d.accept())
        pg.goto(U + '/auth'); pg.get_by_role('button', name='Create a new account').click()
        if role == 'center_admin': pg.get_by_role('radio', name='Service center owner').check()
        pg.get_by_label('Full name').fill(name); pg.get_by_label('Phone number').fill('9999999999')
        pg.get_by_label('Email').fill(f'{name}@t.test'); pg.get_by_label('Password').fill('Passw0rd!x'); pg.get_by_label('I agree').check()
        pg.get_by_role('button', name='Sign up').click()
        try: pg.locator('aside').wait_for()
        except Exception: print('STUCK', problems, pg.locator('body').inner_text()[:600]); raise
        return pg
    def nav(pg, label, shot=None):
        pg.locator('aside nav').get_by_role('link', name=label, exact=True).click(); pg.wait_for_timeout(900)
        for t in pg.locator('.error').all_inner_texts(): problems.append(f'{label}: {t}')
        if shot: pg.screenshot(path=f'/tmp/e2e/{shot}.png', full_page=True)
    def yes(pg):
        # Confirmation boxes are our own dialog now: answer yes when one is open.
        pg.wait_for_timeout(250)
        if pg.locator('dialog.confirm[open]').count(): pg.get_by_role('button', name='Yes, continue').click()
    def press(pg, name):
        pg.get_by_role('button', name=name, exact=True).first.click(); yes(pg); pg.wait_for_timeout(900)
        for t in pg.locator('.error').all_inner_texts(): problems.append(f'after "{name}": {t}')
    def step(label, fn):
        try: fn(); print('ok  ', label)
        except Exception as e: print('FAIL', label, str(e).split('\n')[0][:600]); problems.append(label)

    pub = br.new_page(); pub.goto(U + '/'); pub.wait_for_timeout(500); pub.screenshot(path='/tmp/e2e/landing.png', full_page=True)
    center = person('center', 'center_admin')
    def register():
        for l, v in [('Business name','Fix Hub'),('Business phone','9000000000'),('Business address','1 Road'),('PIN code','302017'),('PIN codes you serve (comma separated)','302017')]:
            center.get_by_label(l, exact=True).fill(v)
        center.get_by_label('Washing Machine').check(); press(center, 'Register')
    step('center registers', register)
    admin = person('admin', 'customer'); sql("update profiles set role='platform_admin' where full_name='admin'"); admin.reload(); admin.wait_for_timeout(900)
    def mfa():
        press(admin, 'Set up authenticator'); admin.get_by_label('6-digit code').fill('123456'); press(admin, 'Confirm code')
    step('admin sets up second sign-in step', mfa)
    step('admin verifies', lambda: press(admin, 'Verify'))
    def techadd():
        nav(center, 'Technicians'); center.get_by_text('Add a technician').click()
        center.get_by_label('Email (the invitation is sent here)').fill('tech@t.test'); center.get_by_label('Name', exact=True).fill('Ravi'); center.get_by_label('Phone', exact=True).fill('9000000001')
        center.get_by_label('Washing Machine').check(); center.get_by_label('Sun', exact=True).check(); press(center, 'Add technician and send invitation')
        assert center.get_by_text('Invitation email sent to tech@t.test').count() == 1, 'no invitation message'
    step('center adds technician and invitation is requested', techadd)
    tech = person('tech', 'customer')
    step('technician accepts invite', lambda: (press(tech, 'Accept invitation'), tech.wait_for_timeout(1500)))
    cust = person('cust', 'customer')
    def raise_():
        nav(cust, 'Raise request'); cust.get_by_label('Category').select_option('Washing Machine')
        for l, v in [('Brand','Acme'),('What is the problem?','The drum does not spin at all'),('Date',day),('From','10:00'),('To','18:00'),('Complete address','2 Street'),('Area / locality','Jagatpura'),('PIN code','302017')]:
            cust.get_by_label(l, exact=True).fill(v)
        press(cust, 'Send request'); cust.wait_for_url('**/request/**')
    step('customer raises request', raise_)
    def quote():
        nav(center, 'Requests & quotes', 'center-requests'); center.get_by_text('Send quotation', exact=True).first.click()
        center.get_by_label('Estimated repair cost (₹)').fill('500'); center.get_by_label('Inspection charge (₹)').fill('100')
        center.get_by_label('Visit date and time (India time)').fill(day + 'T11:00'); center.get_by_label('Warranty (only if offered)').fill('30 days'); press(center, 'Send quotation')
    step('center quotes', quote)
    step('customer selects quote', lambda: (cust.reload(), cust.wait_for_timeout(1500), press(cust, 'Select this center'), cust.screenshot(path='/tmp/e2e/customer-request.png', full_page=True)))
    step('center assigns', lambda: (nav(center, 'Jobs & invoices'), press(center, 'Assign technician'), center.screenshot(path='/tmp/e2e/center-jobs.png', full_page=True)))
    def work():
        nav(tech, 'My jobs', 'tech-jobs'); press(tech, 'I am on the way')
        tech.get_by_label('Start code from the customer').fill(sql("select code from job_otps")); press(tech, 'Start work')
        tech.get_by_text('Inspection report', exact=True).click(); tech.get_by_label('Appliance condition').fill('Fair'); tech.get_by_label('Problem found').fill('Belt broken'); tech.get_by_label('Suggested repair').fill('Replace belt'); press(tech, 'Save report')
        tech.get_by_text('Request extra cost').click(); tech.get_by_label('Extra amount (₹)').fill('200'); tech.get_by_label('Reason and parts needed').fill('New belt'); press(tech, 'Ask customer')
    step('technician works', work)
    step('customer approves extra', lambda: (cust.reload(), cust.wait_for_timeout(1500), press(cust, 'Approve')))
    step('technician completes', lambda: (tech.reload(), tech.wait_for_timeout(1200), tech.get_by_text('Complete the job').click(), tech.get_by_label('Final cost charged (₹)').fill('800'), tech.get_by_label('Repair notes').fill('Belt replaced'), tech.get_by_label('Completion code from the customer').fill(sql('select done_code from job_otps')), press(tech, 'Mark completed')))
    def invoice():
        center.reload(); center.wait_for_timeout(1500); center.get_by_text('Create invoice for').click()
        center.get_by_label('Parts (₹)').fill('200'); center.get_by_label('Labour (₹)').fill('500'); press(center, 'Issue invoice')
    step('center invoices', invoice)
    def rate():
        cust.reload(); cust.wait_for_timeout(1500); press(cust, 'Submit rating')
        cust.get_by_text('Complaints (0)').click(); cust.get_by_label('What happened?').fill('Still noisy'); press(cust, 'File complaint')
        cust.screenshot(path='/tmp/e2e/customer-done.png', full_page=True)
    step('customer rates and complains', rate)
    def sell():
        nav(cust, 'Sell or recycle'); cust.get_by_text('New request').click(); cust.get_by_label('Brand').fill('Acme'); cust.get_by_label('Condition', exact=True).fill('Old but working')
        cust.get_by_label('PIN code').fill('302017'); cust.get_by_label('Pickup address').fill('2 Street'); press(cust, 'Send request')
        nav(center, 'Resale & recycling'); center.get_by_label('You will pay (₹)').fill('900'); press(center, 'Send offer')
        cust.reload(); cust.wait_for_timeout(1500); press(cust, 'Accept')
        center.reload(); center.wait_for_timeout(1500); center.get_by_label('Who will collect it?').fill('Ravi'); press(center, 'Mark collection assigned'); center.get_by_label('Pickup date and time').fill('Friday 11 am'); press(center, 'Mark pickup scheduled')
    step('sell flow', sell)
    for who, pages in [(cust, ['Dashboard','AI assistant','Service history','Profile']), (center, ['Dashboard','Calendar','Complaints','Business profile','Settings']), (tech, ['History & ratings','Profile']), (admin, ['Administration'])]:
        for label in pages: step('page ' + label, lambda: nav(who, label, f'p-{pages[0][:3]}-{label.split()[0]}'))
    def timeline():
        nav(cust, 'Service history'); cust.locator('a.card.row').first.click(); cust.get_by_text('Status timeline').click(); cust.wait_for_timeout(500)
        cust.get_by_text('About this center').click(); cust.screenshot(path='/tmp/e2e/customer-timeline.png', full_page=True)
        assert cust.locator('.timeline li').count() >= 6
    step('customer sees timeline and center details', timeline)
    def delete():
        nav(cust, 'Profile'); press(cust, 'Request account deletion'); admin.reload(); admin.wait_for_timeout(1500); press(admin, 'Remove personal details')
    step('assistant offline fallback', lambda: (nav(cust, 'AI assistant'), cust.get_by_role('button', name='Air Conditioner').click(), cust.get_by_label('Describe the problem').fill('It will not start'), cust.get_by_role('button', name='Send').click(), cust.get_by_text('fixed text, not AI').wait_for()))
    cust.set_viewport_size({'width':390,'height':800}); cust.get_by_role('button', name='Menu', exact=True).click(); cust.screenshot(path='/tmp/e2e/mobile.png')
    cust.set_viewport_size({'width':1280,'height':900})
    def finish():
        nav(center, 'Resale & recycling'); press(center, 'Mark collected'); press(center, 'Mark closed')
    step('center finishes the pickup', finish)
    def shots():
        # Visual review: every page of every role at laptop and phone width. Only when SHOTS=<folder> is set.
        import os
        out = os.environ.get('SHOTS')
        if not out: return
        os.makedirs(out, exist_ok=True)
        sets = [('pub', pub, ['/', '/how-it-works', '/services', '/about', '/contact', '/legal/privacy', '/auth']),
                ('cust', cust, ['/', '/assistant', '/new', '/history', '/sell-recycle', '/account']),
                ('center', center, ['/', '/requests', '/jobs', '/technicians', '/calendar', '/collection', '/complaints', '/business', '/account']),
                ('tech', tech, ['/', '/history', '/account']),
                ('admin', admin, ['/'])]
        for name, pg, paths in sets:
            for w, h in ((1280, 800), (390, 780)):
                pg.set_viewport_size({'width': w, 'height': h})
                for p in paths:
                    pg.goto(U + p); pg.wait_for_timeout(900)
                    pg.screenshot(path=f"{out}/{name}-{'d' if w > 400 else 'm'}-{p.strip('/').replace('/', '_') or 'home'}.png", full_page=True)
                if name == 'cust':
                    pg.goto(U + '/history'); pg.wait_for_timeout(700); pg.locator('a.card.row').first.click(); pg.wait_for_timeout(1200)
                    pg.screenshot(path=f"{out}/cust-{'d' if w > 400 else 'm'}-request.png", full_page=True)
            pg.set_viewport_size({'width': 1280, 'height': 900})
    step('screenshots', shots)
    def tokens():
        cust.reload(); cust.locator('aside').wait_for()
        print('  stored:', cust.evaluate('() => [Object.keys(localStorage), Object.keys(sessionStorage), document.cookie]'), [(c['name'], c['httpOnly']) for c in cust.context.cookies()])
        assert cust.evaluate('() => localStorage.length + sessionStorage.length') == 0, 'something is stored in the browser'
        assert cust.evaluate('() => document.cookie') == '', 'script can read a cookie'
        assert any(c['name'] == 'rx_rt' and c['httpOnly'] for c in cust.context.cookies())
    step('stays signed in after reload, no token readable by scripts', tokens)
    def mobile():
        bad = []
        for pg, paths in ((cust, ['/', '/assistant', '/new', '/history', '/sell-recycle', '/account']),
                          (center, ['/', '/requests', '/jobs', '/technicians', '/calendar', '/collection', '/complaints', '/business', '/account']),
                          (tech, ['/', '/history', '/account'])):
            pg.set_viewport_size({'width': 360, 'height': 780})
            for p in paths:
                pg.goto(U + p); pg.wait_for_timeout(900)
                over = pg.evaluate('() => document.documentElement.scrollWidth - document.documentElement.clientWidth')
                if over > 1:
                    who = pg.evaluate("() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.table-wrap')).slice(0, 4).map(e => e.tagName + '.' + e.className + ' < ' + e.parentElement.tagName + '.' + e.parentElement.className)")
                    bad.append(f'{p} overflows by {over}px: {who}')
                pg.screenshot(path=f'/tmp/e2e/m-{abs(hash(p + str(id(pg)))) % 10000}.png', full_page=True)
            pg.set_viewport_size({'width': 1280, 'height': 900})
        assert not bad, '; '.join(bad)
    step('phone width: no sideways scrolling on any page', mobile)
    def removetech():
        nav(center, 'Technicians'); center.get_by_text('Add a technician').click(); add = center.locator('details.card').last
        add.get_by_label('Email (the invitation is sent here)').fill('gone@t.test'); add.get_by_label('Name', exact=True).fill('Gone'); add.get_by_label('Phone', exact=True).fill('9000000002')
        add.get_by_label('Washing Machine').check(); add.get_by_label('Sun', exact=True).check(); press(center, 'Add technician and send invitation')
        card = center.locator('.card', has_text='gone@t.test').last
        card.get_by_role('button', name='Remove technician').click(); yes(center); center.wait_for_timeout(1200)
        assert center.get_by_text('gone@t.test').count() == 0, 'removed technician still listed'
        assert center.get_by_text('Ravi').count() >= 1, 'other technician disappeared'
    step('center removes a technician', removetech)
    step('account deletion', delete)
    def logout():
        center.get_by_role('button', name='Log out', exact=True).click(); center.wait_for_timeout(900); center.reload(); center.wait_for_timeout(1200)
        assert center.locator('aside').count() == 0 and not center.context.cookies()
    step('log out ends the session', logout)
    admin.screenshot(path='/tmp/e2e/admin.png', full_page=True)
    print('final status:', sql('select status from repair_requests'), '| invoices', sql('select count(*) from invoices'), '| disposal', sql('select status from disposals'))
    br.close()
print('PROBLEMS:', *dict.fromkeys(problems), sep='\n  ')
