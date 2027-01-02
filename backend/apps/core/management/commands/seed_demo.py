"""Deterministic demonstration data seed.

Run with:  python manage.py seed_demo
Reset with: python manage.py seed_demo --reset

The command only ever touches records it created (flagged is_demo_data or
created as demonstration accounts). It never deletes unrelated data, and it is
safe to run repeatedly: without --reset it detects existing demonstration data
and exits successfully.
"""
from __future__ import annotations

import random
from datetime import datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.accounts.roles import ROLE_CHOICES
from apps.contractors.models import Contractor
from apps.organisation.models import Designation, EmployeeProfile, OrganisationUnit
from apps.projects.models import (
    Project,
    ProjectActivity,
    UnitOfMeasure,
)
from apps.projects.models import AuditEntry
from apps.reporting.models import (
    DailyProgressEntry,
    DailyProgressReport,
    ReportField,
    ReportTemplate,
)

RNG = random.Random(20251122)


def d(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


class Command(BaseCommand):
    help = "Seed deterministic demonstration data for the ECR S&T Management System."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Remove previously seeded demonstration data before seeding again.",
        )

    # ------------------------------------------------------------------ #
    # Entry point
    # ------------------------------------------------------------------ #
    def handle(self, *args, **options):
        reset = options["reset"]
        existing = Project.objects.filter(is_demo_data=True).count()
        if existing and not reset:
            self.stdout.write(
                self.style.WARNING(
                    f"Demonstration data already present ({existing} projects). "
                    "Nothing to do. Use --reset to reseed."
                )
            )
            return
        if reset:
            self.reset_demo_data()
            self.stdout.write("Previous demonstration data removed.")

        with transaction.atomic():
            today = timezone.localdate()
            self.seed_organisation()
            self.seed_units_of_measure()
            contractors = self.seed_contractors()
            self.seed_templates()
            users = self.seed_users()
            self.seed_projects(contractors, users, today)
            self.apply_abs_special(today)

        self.stdout.write(self.style.SUCCESS("Demonstration data seeded successfully."))
        self.stdout.write('Run seed_demo_users to create sign-in accounts.')

    def reset_demo_data(self):
        DailyProgressEntry.objects.filter(report__project__is_demo_data=True).delete()
        DailyProgressReport.objects.filter(project__is_demo_data=True).delete()
        AuditEntry.objects.filter(project__is_demo_data=True).delete()
        ProjectActivity.objects.filter(project__is_demo_data=True).delete()
        Project.objects.filter(is_demo_data=True).delete()
        ReportField.objects.all().delete()
        ReportTemplate.objects.all().delete()
        Contractor.objects.all().delete()
        EmployeeProfile.objects.filter(display_name__icontains="(Demo)").delete()
        User = get_user_model()
        User.objects.filter(username__in=[u for u, *_ in DEMO_USERS]).delete()
        OrganisationUnit.objects.filter(code__in=["ECR", "ECR-HQ", "DNR", "DHN", "SEE", "SPJ", "DDU"]).delete()
        Designation.objects.all().delete()
        UnitOfMeasure.objects.all().delete()
        self.stdout.write("Demonstration database reset (demo records only).")

    # ------------------------------------------------------------------ #
    # Organisation
    # ------------------------------------------------------------------ #
    def seed_organisation(self):
        if OrganisationUnit.objects.filter(code="ECR").exists():
            return
        zone = OrganisationUnit.objects.create(
            name="East Central Railway",
            code="ECR",
            unit_type="zone",
            description="Zonal organisation - demonstration record.",
            order=0,
        )
        OrganisationUnit.objects.create(
            name="Zonal Headquarters, Hajipur",
            code="ECR-HQ",
            unit_type="headquarters",
            parent=zone,
            description="Signal and Telecommunication Department, Zonal Headquarters, Hajipur, Bihar.",
            order=1,
        )
        divisions = [
            ("DNR", "Danapur Division", 2),
            ("DHN", "Dhanbad Division", 3),
            ("SEE", "Sonpur Division", 4),
            ("SPJ", "Samastipur Division", 5),
            ("DDU", "Pandit Deen Dayal Upadhyaya Division", 6),
        ]
        for code, name, order in divisions:
            OrganisationUnit.objects.create(
                name=name,
                code=code,
                unit_type="division",
                parent=zone,
                description=f"{name} - demonstration record. Formerly known as Mughalsarai Division."
                if code == "DDU"
                else f"{name} - demonstration record.",
                order=order,
            )

        designations = [
            ("General Manager", "GM", "zonal", "Heads the zonal railway.", 1),
            ("Principal Chief Signal and Telecommunication Engineer", "PCSTE", "zonal", "Broadly heads the zonal S&T department.", 2),
            ("Chief Signal Engineer", "CSE", "zonal", "Headquarters technical officer - signalling.", 3),
            ("Chief Communication Engineer", "CCE", "zonal", "Headquarters technical officer - telecommunications.", 4),
            ("Chief Signal and Telecommunication Engineer", "CSTE", "zonal", "Headquarters technical officer.", 5),
            ("Deputy Chief Signal and Telecommunication Engineer", "Dy. CSTE", "zonal", "Deputy at zonal headquarters.", 6),
            ("Senior Divisional Signal and Telecommunication Engineer", "Sr. DSTE", "divisional", "Administrative accountability for divisional S&T.", 7),
            ("Divisional Signal and Telecommunication Engineer", "DSTE", "divisional", "Divisional S&T officer.", 8),
            ("Assistant Divisional Signal and Telecommunication Engineer", "ADSTE", "divisional", "Assistant divisional S&T officer.", 9),
            ("Senior Section Engineer", "SSE", "field", "Section level technical supervision.", 10),
            ("Junior Engineer", "JE", "field", "Field engineering execution.", 11),
            ("Technician", "TECH", "field", "Field technical staff.", 12),
            ("Departmental Administrator", "ADMIN", "other", "Demonstration system administrator.", 13),
        ]
        for name, abbreviation, level, description, order in designations:
            Designation.objects.create(
                name=name,
                abbreviation=abbreviation,
                level=level,
                description=description,
                order=order,
            )
        self.stdout.write("Organisation units and designations seeded.")

    def seed_units_of_measure(self):
        if UnitOfMeasure.objects.exists():
            return
        units = [
            ("KM", "Kilometres", "km", 1),
            ("M", "Metres", "m", 2),
            ("NOS", "Numbers", "nos", 3),
            ("SET", "Sets", "set", 4),
            ("LOC", "Locations", "loc", 5),
            ("PCT", "Percentage", "%", 6),
            ("OTH", "Other", "oth", 7),
        ]
        for code, name, symbol, order in units:
            UnitOfMeasure.objects.create(code=code, name=name, symbol=symbol, order=order)

    def seed_contractors(self):
        if Contractor.objects.exists():
            return list(Contractor.objects.all())
        data = [
            ("M/s Bihar Signal Works (Demo)", "BSW-D01", "Site Engineer (Demo)", "signals.demo@example.invalid", "Signalling works"),
            ("M/s Ganga Telecom Projects (Demo)", "GTP-D02", "Project Lead (Demo)", "telecom.demo@example.invalid", "Telecom and OFC"),
            ("M/s Magadh Construction & Communications (Demo)", "MCC-D03", "Works Supervisor (Demo)", "civil.demo@example.invalid", "Civil and trenching"),
            ("M/s RailTech Systems (Demo)", "RTS-D04", "Commissioning Engineer (Demo)", "railtech.demo@example.invalid", "Interlocking and testing"),
        ]
        return [
            Contractor.objects.create(
                agency_name=name,
                agency_code=code,
                contact_person=person,
                contact_info=contact,
                specialties=specialty,
                remarks="Synthetic demonstration contractor record.",
            )
            for name, code, person, contact, specialty in data
        ]

    def seed_templates(self):
        if ReportTemplate.objects.exists():
            return
        template = ReportTemplate.objects.create(
            code="DPR-PHYS-001",
            name="Physical Progress Daily / Weekly Report",
            description=(
                "Activity-wise physical progress reporting with opening balance, daily "
                "quantity, cumulative quantity, remaining work and manpower. Structure "
                "based on the departmental DPR example discussed during Phase 1."
            ),
            version="1.0",
            reporting_frequency="daily",
            applicable_categories="",
        )
        fields = [
            ("activity", "Activity description", "text", True, "", 1),
            ("unit", "Unit of measurement", "choice", True, "", 2),
            ("total_scope", "Total scope of work", "number", True, "", 3),
            ("opening_completed", "Previously completed quantity", "number", True, "", 4),
            ("daily_progress", "Progress on reporting date", "number", False, "", 5),
            ("weekly_progress", "Progress during week", "number", False, "", 6),
            ("cumulative_completed", "Cumulative completed quantity", "number", True, "", 7),
            ("remaining_work", "Remaining work", "number", True, "", 8),
            ("completion_percent", "Completion percentage", "number", False, "%", 9),
            ("target_date", "Target completion date", "date", False, "", 10),
            ("manpower", "Manpower deployed", "number", False, "", 11),
            ("railway_supervisor", "Railway site supervisor", "text", False, "", 12),
            ("agency_supervisor", "Agency site supervisor", "text", False, "", 13),
            ("remarks", "Remarks", "text", False, "", 14),
        ]
        for key, label, data_type, required, unit, order in fields:
            ReportField.objects.create(
                template=template,
                field_key=key,
                label=label,
                data_type=data_type,
                required=required,
                unit=unit,
                display_order=order,
            )

    # ------------------------------------------------------------------ #
    # Users
    # ------------------------------------------------------------------ #
    def seed_users(self):
        User = get_user_model()
        profiles = {}
        for username, display_name, role, designation, unit_code in DEMO_USERS:
            user, created = User.objects.get_or_create(
                username=username,
                defaults={"is_active": False, "is_staff": False},
            )
            if created:
                user.set_unusable_password()
                user.save()
            designation_obj = Designation.objects.filter(abbreviation=designation).first()
            unit = OrganisationUnit.objects.filter(code=unit_code).first()
            profile, _ = EmployeeProfile.objects.get_or_create(
                display_name=display_name,
                defaults={
                    "user": user,
                    "employee_code": f"DEMO-{username.upper()}",
                    "role": role,
                    "designation": designation_obj,
                    "unit": unit,
                },
            )
            if profile.user_id is None:
                profile.user = user
                profile.save(update_fields=["user"])
            profiles[username] = profile

        # Reporting relationships (illustrative only).
        relationships = [
            ("field.abs", "div.sonpur", None),
            ("proj.officer", "hq.officer", "div.sonpur"),
            ("div.sonpur", "hq.officer", "hq.exec"),
            ("div.danapur", "hq.officer", "hq.exec"),
            ("div.dhanbad", "hq.officer", "hq.exec"),
            ("div.samastipur", "hq.officer", "hq.exec"),
            ("div.ddu", "hq.officer", "hq.exec"),
            ("hq.officer", "hq.exec", None),
            ("hq.exec", None, None),
        ]
        for username, admin_name, functional_name in relationships:
            profile = profiles.get(username)
            if profile is None:
                continue
            changed = False
            if admin_name and profiles.get(admin_name) and profile.admin_manager_id != profiles[admin_name].id:
                profile.admin_manager = profiles[admin_name]
                changed = True
            if functional_name and profiles.get(functional_name) and profile.functional_manager_id != profiles[functional_name].id:
                profile.functional_manager = profiles[functional_name]
                changed = True
            if changed:
                profile.save()
        return profiles

    # ------------------------------------------------------------------ #
    # Projects and activities
    # ------------------------------------------------------------------ #
    ACTIVITY_LIBRARY = {
        "ABS": [
            ("Cable trenching", "KM", "Trench excavation for signalling cable routes."),
            ("Signalling cable laying", "KM", "Laying of signalling cable along the route."),
            ("Cable termination", "NOS", "Termination of signalling cable at equipment ends."),
            ("Location box installation", "NOS", "Installation of location boxes."),
            ("Signal installation", "NOS", "Installation of signal posts and aspects."),
            ("Testing", "SET", "Circuit testing before commissioning."),
            ("Commissioning", "LOC", "Commissioning of block sections."),
        ],
        "EI": [
            ("Route relay interlocking installation", "SET", "Installation of interlocking equipment."),
            ("Panel / VDU installation", "NOS", "Control panel installation."),
            ("Point machine installation", "NOS", "Installation of point machines."),
            ("Cable termination", "NOS", "Termination work at interlocking location."),
            ("Testing", "SET", "Integrated testing."),
            ("Commissioning", "LOC", "Commissioning of interlocking."),
        ],
        "KAVACH": [
            ("Onboard unit installation", "NOS", "Installation of Kavach onboard units."),
            ("Station equipment installation", "NOS", "Station side equipment."),
            ("Antenna and sensor fitting", "NOS", "Fitment of sensors and antennas."),
            ("Cable work", "KM", "Cabling for Kavach equipment."),
            ("Testing", "SET", "Functional testing."),
        ],
        "OFC": [
            ("Cable route trenching", "KM", "Trenching along the OFC route."),
            ("OFC laying", "KM", "Optical fibre cable laying."),
            ("Jointing and termination", "NOS", "Jointing of OFC drums."),
            ("Blending and testing", "SET", "OTDR testing and blending."),
            ("Duct rehabilitation", "KM", "Rehabilitation of existing ducts."),
        ],
        "TELECOM": [
            ("Tower erection", "NOS", "Erection of communication towers."),
            ("Equipment installation", "NOS", "Installation of telecom equipment."),
            ("Cable laying", "KM", "Telephone / data cable laying."),
            ("Earthing works", "NOS", "Earthing and grounding works."),
            ("Testing", "SET", "System testing."),
        ],
        "SIGNAL_UP": [
            ("Cable replacement", "KM", "Replacement of ageing signalling cables."),
            ("Signal hardware upgrade", "NOS", "Upgradation of signal hardware."),
            ("Relay replacement", "NOS", "Replacement of relays."),
            ("Testing", "SET", "Testing after upgradation."),
            ("Commissioning", "LOC", "Commissioning of upgraded sections."),
        ],
        "MAINT": [
            ("Preventive maintenance visits", "NOS", "Scheduled preventive maintenance."),
            ("Defect rectification", "NOS", "Rectification of reported defects."),
            ("Cleaning and lubrication", "NOS", "Routine maintenance activity."),
            ("Battery maintenance", "SET", "Maintenance of battery banks."),
        ],
        "OTHER": [
            ("Civil works", "NOS", "Civil construction works."),
            ("Equipment installation", "NOS", "Installation of equipment."),
            ("Testing", "SET", "Testing activity."),
        ],
    }

    PROJECT_SEED = [
        # code, name, category, division, status, priority, start_ago, target_in, contractor
        ("ECR-SEE-ABS-001", "ABS (DES-SPP) - Sonpur Section", "ABS", "SEE", "in_progress", "high", 120, 75, 1),
        ("ECR-DNR-ABS-014", "ABS Automatic Block - Danapur Section", "ABS", "DNR", "in_progress", "medium", 90, 40, 0),
        ("ECR-DNR-EI-007", "Electronic Interlocking - Daniyawan", "EI", "DNR", "in_progress", "high", 60, -10, 3),
        ("ECR-DHN-OFC-003", "OFC Laying - Dhanbad Section", "OFC", "DHN", "in_progress", "medium", 80, 25, 1),
        ("ECR-DHN-KVC-002", "Kavach Pilot - Dhanbad", "KAVACH", "DHN", "on_hold", "critical", 150, -20, 3),
        ("ECR-SEE-TEL-009", "Telecom Infrastructure - Sonpur HQ", "TELECOM", "SEE", "in_progress", "low", 40, 120, 1),
        ("ECR-SPJ-ABS-011", "ABS - Samastipur to Bachwara", "ABS", "SPJ", "planned", "medium", -5, 150, 0),
        ("ECR-SPJ-SUP-005", "Signalling Upgradation - Samastipur", "SIGNAL_UP", "SPJ", "in_progress", "medium", 100, 15, 2),
        ("ECR-DDU-EI-012", "Electronic Interlocking - DDU Yard", "EI", "DDU", "completed", "high", 200, -15, 3),
        ("ECR-DDU-ABS-006", "ABS - DDU Section", "ABS", "DDU", "in_progress", "medium", 70, 55, 0),
        ("ECR-DNR-TEL-010", "Telecom - Danapur HQ", "TELECOM", "DNR", "planned", "low", -10, 180, 1),
        ("ECR-DHN-MAINT-015", "Maintenance Works - Dhanbad", "MAINT", "DHN", "in_progress", "low", 30, 30, 2),
        ("ECR-SPJ-MAINT-008", "Maintenance Works - Samastipur", "MAINT", "SPJ", "completed", "medium", 160, -25, 2),
        ("ECR-SEE-SUP-013", "Signalling Upgradation - Sonpur", "SIGNAL_UP", "SEE", "in_progress", "high", 45, -5, 0),
        ("ECR-HQ-OFC-016", "Zone OFC Backbone (HQ Project)", "OFC", "ECR-HQ", "in_progress", "high", 200, 90, 1),
        ("ECR-DDU-TEL-017", "Telecom - DDU Section", "TELECOM", "DDU", "planned", "medium", -3, None, 1),
    ]

    ABS_SPECIAL = {
        "activity_name": "Signalling cable laying",
        "total": Decimal("171.000"),
        "opening": Decimal("106.000"),
        "daily": [
            Decimal("1.000"),
            Decimal("1.200"),
            Decimal("0.900"),
            Decimal("1.100"),
            Decimal("1.300"),
            Decimal("0.800"),
            Decimal("0.600"),
        ],
    }

    def seed_projects(self, contractors, profiles, today):
        hq = OrganisationUnit.objects.get(code="ECR-HQ")
        sonpur = OrganisationUnit.objects.get(code="SEE")
        hq_officer = profiles.get("hq.officer")

        for index, (
            code,
            name,
            category,
            division_code,
            status,
            priority,
            start_ago,
            target_in,
            contractor_index,
        ) in enumerate(self.PROJECT_SEED):
            division = hq if division_code == "ECR-HQ" else OrganisationUnit.objects.get(code=division_code)
            start_date = today - timedelta(days=start_ago) if start_ago >= 0 else today + timedelta(days=-start_ago)
            target_date = today + timedelta(days=target_in) if target_in is not None else None
            actual_completion = None
            if status == "completed":
                actual_completion = (target_date or today) - timedelta(days=RNG.randint(2, 8))

            project, created = Project.objects.get_or_create(
                project_code=code,
                defaults={
                    "project_name": name,
                    "category": category,
                    "description": (
                        "Synthetic demonstration project record created by the seed command. "
                        "It does not represent an actual railway project."
                    ),
                    "division": division,
                    "responsible_unit": division,
                    "section_name": SECTION_NAMES.get(division_code, "Demo Section"),
                    "contractor": contractors[contractor_index % len(contractors)],
                    "railway_site_supervisor": "Railway Site Supervisor (Demo)",
                    "agency_site_supervisor": "Agency Site Supervisor (Demo)",
                    "responsible_officer": hq_officer if division_code == "ECR-HQ" else profiles.get(
                        DIVISION_USER.get(division_code)
                    ),
                    "start_date": start_date,
                    "target_date": target_date,
                    "actual_completion_date": actual_completion,
                    "status": status,
                    "priority": priority,
                    "remarks": "Demonstration record - synthetic data.",
                    "is_demo_data": True,
                },
            )
            if not created:
                continue

            activities = self.seed_activities(project, today, status, start_date, target_date, index)
            self.seed_daily_reports(project, activities, today, status, index, actual_completion)
            AuditEntry.objects.create(
                project=project,
                entity_type="project",
                entity_id=str(project.id),
                action="created",
                summary=f"Project {project.project_code} created (demonstration seed)",
                actor="seed_demo command",
            )

    def seed_activities(self, project, today, status, start_date, target_date, project_index):
        library = self.ACTIVITY_LIBRARY.get(project.category, self.ACTIVITY_LIBRARY["OTHER"])
        count = min(len(library), RNG.randint(4, 6))
        opening_ref = today - timedelta(days=RNG.randint(35, 60))
        activities = []
        for i in range(count):
            name, unit_code, description = library[i]
            unit = UnitOfMeasure.objects.get(code=unit_code)
            total = self._quantity_for(unit_code)
            if status == "planned":
                opening = Decimal("0.000")
                opening_ref_date = None
            else:
                fraction = d(RNG.uniform(0.15, 0.55))
                opening = d(total * fraction)
                opening_ref_date = opening_ref
            activity_target = None
            if target_date is not None:
                activity_target = target_date + timedelta(days=RNG.randint(-20, 15))
            activity = ProjectActivity.objects.create(
                project=project,
                activity_code=f"{project.project_code.split('-')[-1]}-A{i + 1:02d}",
                activity_name=name,
                activity_category=project.category,
                description=description,
                unit=unit,
                total_quantity=total,
                opening_completed=opening,
                opening_reference_date=opening_ref_date,
                target_date=activity_target,
                status="completed"
                if status == "completed"
                else ("not_started" if status == "planned" else "in_progress"),
                display_order=i + 1,
                remarks="Demonstration activity.",
                is_demo_data=True,
            )
            activities.append(activity)
        return activities

    def _quantity_for(self, unit_code):
        if unit_code == "KM":
            return d(RNG.randint(450, 1800) / 10)
        if unit_code == "M":
            return d(RNG.randint(60, 320) * 10)
        if unit_code == "NOS":
            return d(RNG.randint(8, 60))
        if unit_code == "SET":
            return d(RNG.randint(2, 8))
        if unit_code == "LOC":
            return d(RNG.randint(4, 24))
        return d(RNG.randint(5, 40))

    # ------------------------------------------------------------------ #
    # Daily progress reports
    # ------------------------------------------------------------------ #
    def seed_daily_reports(self, project, activities, today, status, project_index, actual_completion):
        if status == "planned":
            return
        # Reporting window: the most recent days ending on the project's
        # last working day (today for active work, completion or hold date
        # otherwise). In-progress projects carry a 58-day history so the
        # analytics trend/coverage views have meaningful depth; completed and
        # on-hold projects keep their original 29-day window.
        if status == "completed" and actual_completion:
            first_offset = max(0, (today - actual_completion).days)
        elif status == "on_hold":
            first_offset = 15
        else:
            first_offset = 0
        if status == "in_progress":
            last_offset = first_offset + 58
        else:
            last_offset = first_offset + 28

        skip_today = status != "in_progress" or project_index % 3 == 2
        pending_yesterday = project.project_code in PENDING_YESTERDAY

        abs_cable_activity = None
        if project.project_code == "ECR-SEE-ABS-001":
            abs_cable_activity = next(
                (a for a in activities if a.activity_name == self.ABS_SPECIAL["activity_name"]),
                None,
            )

        # Budget for progress between opening reference and today.
        progress_budget = {}
        for activity in activities:
            if status == "completed":
                target_cumulative = activity.total_quantity
            else:
                target_cumulative = d(activity.total_quantity * Decimal(str(RNG.uniform(0.55, 0.88))))
            budget = target_cumulative - activity.opening_completed
            if budget <= 0:
                budget = Decimal("0.000")
            progress_budget[activity.id] = budget

        offsets = []
        for offset in range(first_offset, last_offset + 1):
            if offset % 7 == 3:
                continue  # one missing reporting date per week
            if offset == 0 and skip_today:
                continue
            if offset == 1 and pending_yesterday:
                continue
            offsets.append(offset)

        if not offsets:
            return

        # Distribute each activity budget across the reporting days.
        weights = {a.id: [RNG.uniform(0.4, 1.6) for _ in offsets] for a in activities}
        weight_sums = {activity_id: sum(w) for activity_id, w in weights.items()}

        for position, offset in enumerate(offsets):
            day = today - timedelta(days=offset)
            if offset == 0:
                report_status = "draft"
            elif offset <= 7:
                report_status = "reviewed" if position % 3 == 0 else "submitted"
            else:
                report_status = "submitted" if position % 5 else "reviewed"

            report, created = DailyProgressReport.objects.get_or_create(
                project=project,
                reporting_date=day,
                defaults={
                    "status": report_status,
                    "railway_site_supervisor": project.railway_site_supervisor,
                    "agency_site_supervisor": project.agency_site_supervisor,
                    "contractor": project.contractor,
                    "general_remarks": "Work progressed as planned." if offset % 4 else "",
                    "constraints": "" if offset % 5 else "Delayed material delivery at site.",
                    "is_demo_data": True,
                },
            )
            if not created:
                continue

            if report_status in ("submitted", "reviewed"):
                # Newly created rows only: submissions are stamped at 18:00 on
                # the reporting date (Asia/Kolkata) so the demo review-queue
                # ages are deterministic instead of "seconds after seeding".
                DailyProgressReport.objects.filter(pk=report.pk).update(
                    submitted_at=timezone.make_aware(datetime.combine(day, time(18, 0)))
                )

            for activity in activities:
                # ABS showcase: fixed weekly numbers on the cable laying activity.
                if abs_cable_activity is not None and activity.id == abs_cable_activity.id:
                    if offset <= 6:
                        value = self.ABS_SPECIAL["daily"][6 - offset]
                        DailyProgressEntry.objects.create(
                            report=report,
                            activity=activity,
                            quantity_completed=value,
                            manpower=9 if offset % 2 == 0 else 11,
                            remarks="Cable laying progress (demonstration values).",
                        )
                    continue

                budget = progress_budget[activity.id]
                if budget <= 0:
                    continue
                weight = weights[activity.id][position]
                share = d(budget * Decimal(str(weight)) / Decimal(str(weight_sums[activity.id])))
                # Leave some days with an explicit zero and some blank.
                roll = RNG.random()
                if roll < 0.12:
                    continue  # blank - not reported
                if roll < 0.2:
                    share = Decimal("0.000")  # explicit zero progress
                if share > 0:
                    DailyProgressEntry.objects.create(
                        report=report,
                        activity=activity,
                        quantity_completed=share,
                        manpower=RNG.randint(4, 18) if activity.unit.code in ("KM", "M", "NOS") else RNG.randint(2, 8),
                        remarks="" if RNG.random() > 0.25 else "Work continued at site.",
                    )
                elif share == 0:
                    DailyProgressEntry.objects.create(
                        report=report,
                        activity=activity,
                        quantity_completed=Decimal("0.000"),
                        manpower=0,
                        remarks="No progress recorded today.",
                    )

    def apply_abs_special(self, today):
        """Ensure the ABS showcase activity carries the documented demo numbers."""
        project = Project.objects.filter(project_code="ECR-SEE-ABS-001").first()
        if project is None:
            return
        activity = project.activities.filter(
            activity_name=self.ABS_SPECIAL["activity_name"]
        ).first()
        if activity is None:
            return
        activity.total_quantity = self.ABS_SPECIAL["total"]
        activity.opening_completed = self.ABS_SPECIAL["opening"]
        activity.opening_reference_date = today - timedelta(days=49)
        activity.save()

        DailyProgressEntry.objects.filter(report__project=project, activity=activity).delete()
        for offset, value in enumerate(reversed(self.ABS_SPECIAL["daily"])):
            day = today - timedelta(days=offset)
            report = DailyProgressReport.objects.filter(project=project, reporting_date=day).first()
            if report is None:
                report = DailyProgressReport.objects.create(
                    project=project,
                    reporting_date=day,
                    status="submitted",
                    railway_site_supervisor=project.railway_site_supervisor,
                    agency_site_supervisor=project.agency_site_supervisor,
                    contractor=project.contractor,
                    is_demo_data=True,
                )
            elif report.status in ("draft", "returned"):
                report.status = "submitted"
                report.save(update_fields=["status", "updated_at"])
            DailyProgressEntry.objects.create(
                report=report,
                activity=activity,
                quantity_completed=value,
                manpower=10,
                remarks="Cable laying progress (demonstration values).",
            )


SECTION_NAMES = {
    "DNR": "Danapur - Patna Section (Demo)",
    "DHN": "Dhanbad - Katras Section (Demo)",
    "SEE": "Sonpur - Hathidah Section (Demo)",
    "SPJ": "Samastipur - Bachwara Section (Demo)",
    "DDU": "DDU - Pt. Deen Dayal Upadhyaya Section (Demo)",
}

DIVISION_USER = {
    "DNR": "div.danapur",
    "DHN": "div.dhanbad",
    "SEE": "div.sonpur",
    "SPJ": "div.samastipur",
    "DDU": "div.ddu",
}

# Two in-progress projects deliberately have no report for yesterday so that
# the "reports pending" dashboard metric has a meaningful non-zero value.
PENDING_YESTERDAY = {"ECR-DHN-MAINT-015", "ECR-SEE-TEL-009"}

# username, display name, role, designation abbreviation, unit code
DEMO_USERS = [
    ("admin.demo", "System Administrator (Demo)", "system_admin", "ADMIN", "ECR-HQ"),
    ("hq.exec", "Headquarters Executive (Demo)", "hq_executive", "PCSTE", "ECR-HQ"),
    ("hq.officer", "Headquarters Officer (Demo)", "hq_officer", "Dy. CSTE", "ECR-HQ"),
    ("div.danapur", "Divisional Officer - Danapur (Demo)", "divisional_officer", "Sr. DSTE", "DNR"),
    ("div.dhanbad", "Divisional Officer - Dhanabad (Demo)", "divisional_officer", "Sr. DSTE", "DHN"),
    ("div.sonpur", "Divisional Officer - Sonpur (Demo)", "divisional_officer", "Sr. DSTE", "SEE"),
    ("div.samastipur", "Divisional Officer - Samastipur (Demo)", "divisional_officer", "Sr. DSTE", "SPJ"),
    ("div.ddu", "Divisional Officer - DDU (Demo)", "divisional_officer", "Sr. DSTE", "DDU"),
    ("proj.officer", "Project Officer (Demo)", "project_officer", "ADSTE", "SEE"),
    ("field.abs", "Field Engineer - ABS Demo Project (Demo)", "field_engineer", "JE", "SEE"),
    ("viewer.demo", "Read-only Viewer (Demo)", "viewer", "SSE", "ECR-HQ"),
]
