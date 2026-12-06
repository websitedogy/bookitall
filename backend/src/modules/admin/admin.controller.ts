import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { AdminService } from './admin.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { PANEL_ROLES, UserRole } from '../../common/enums/user-role.enum';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  AdminBookingsQuery,
  AdminListingsQuery,
  AdminPaymentsQuery,
  AdminPayoutsQuery,
  AdminSupportQuery,
  AdminUsersQuery,
  AddVendorCreditsDto,
  CreateStaffDto,
  SetSubEditorPermissionsDto,
  CreateSupportTicketDto,
  SetCreditsPerOrderDto,
  SetVendorCreditsDto,
  PatchBookingStatusDto,
  PatchSupportDto,
  PatchUserStatusDto,
  ProcessPayoutBodyDto,
  SupportMessageDto,
} from './dto/admin.dto';

@Controller()
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('admin/my-permissions')
  @Roles(...PANEL_ROLES)
  myPermissions(@CurrentUser('id') userId: string) {
    return this.admin.getStaffPermissions(userId);
  }

  @Public()
  @Post('support/tickets')
  createTicket(@Body() dto: CreateSupportTicketDto, @CurrentUser('id') userId?: string) {
    return this.admin.createTicket(dto, userId);
  }

  @Get('support/chats')
  myChats(@CurrentUser('id') userId: string, @Query() query: AdminSupportQuery) {
    return this.admin.listMyTickets(userId, query.page, query.limit, query.bucket);
  }

  @Post('support/chats')
  startChat(@CurrentUser('id') userId: string, @Query('force') force?: string) {
    return this.admin.startUserChat(userId, force === '1' || force === 'true');
  }

  @Get('support/chats/:id')
  myChat(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.admin.getUserTicket(userId, id);
  }

  @Post('support/chats/:id/messages')
  sendUserMessage(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: SupportMessageDto,
  ) {
    return this.admin.addUserMessage(userId, id, dto.body);
  }

  @Patch('support/chats/:id')
  closeMyChat(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: PatchSupportDto,
  ) {
    return this.admin.updateUserTicket(userId, id, dto);
  }

  @Permissions('dashboard.view')
  @Get('admin/dashboard')
  @Roles(...PANEL_ROLES)
  dashboard() {
    return this.admin.dashboard();
  }

  @Permissions('dashboard.view')
  @Get('admin/overview')
  @Roles(...PANEL_ROLES)
  overview() {
    return this.admin.dashboard();
  }

  @Permissions('users.view')
  @Get('admin/users')
  @Roles(...PANEL_ROLES)
  usersList(@Query() query: AdminUsersQuery) {
    return this.admin.listUsers({
      page: query.page,
      limit: query.limit,
      role: query.role,
      status: query.status,
      bucket: query.bucket,
      q: query.q,
    });
  }

  @Permissions('users.view_details')
  @Get('admin/users/:id/report')
  @Roles(...PANEL_ROLES)
  vendorReport(@Param('id') id: string) {
    return this.admin.vendorReport(id);
  }

  @Permissions('users.view_details')
  @Get('admin/users/:id')
  @Roles(...PANEL_ROLES)
  userDetail(@Param('id') id: string) {
    return this.admin.getUser(id);
  }

  @Permissions('users.change_status')
  @Patch('admin/users/:id/verification')
  @Roles(...PANEL_ROLES)
  setDriverVerification(
    @Param('id') id: string,
    @Body('verificationStatus') verificationStatus: string,
  ) {
    return this.admin.setDriverVerification(id, verificationStatus);
  }

  @Permissions('users.change_status')
  @Patch('admin/users/:id/status')
  @Roles(...PANEL_ROLES)
  setStatus(@Param('id') id: string, @Body() dto: PatchUserStatusDto) {
    return this.admin.setUserStatus(id, dto.status);
  }

  @Post('admin/users/:id/credits')
  @Roles(UserRole.SUPER_ADMIN)
  addVendorCredits(@Param('id') id: string, @Body() dto: AddVendorCreditsDto) {
    return this.admin.addVendorCredits(id, dto.points);
  }

  @Patch('admin/users/:id/credits')
  @Roles(UserRole.SUPER_ADMIN)
  setVendorCredits(@Param('id') id: string, @Body() dto: SetVendorCreditsDto) {
    return this.admin.setVendorCredits(id, dto.points);
  }

  @Get('admin/vendor-credits/settings')
  @Roles(UserRole.SUPER_ADMIN)
  vendorCreditSettings() {
    return this.admin.getCreditsPerOrder();
  }

  @Patch('admin/vendor-credits/settings')
  @Roles(UserRole.SUPER_ADMIN)
  setVendorCreditSettings(@Body() dto: SetCreditsPerOrderDto) {
    return this.admin.setCreditsPerOrder(dto.points, dto.serviceType);
  }

  @Get('admin/staff')
  @Roles(UserRole.SUPER_ADMIN)
  staff() {
    return this.admin.listStaff();
  }

  @Get('admin/staff/:id/permissions')
  @Roles(UserRole.SUPER_ADMIN)
  staffPermissions(@Param('id') id: string) {
    return this.admin.getStaffPermissions(id);
  }

  @Patch('admin/staff/:id/permissions')
  @Roles(UserRole.SUPER_ADMIN)
  setStaffPermissions(
    @Param('id') id: string,
    @Body() dto: SetSubEditorPermissionsDto,
  ) {
    return this.admin.setStaffPermissions(id, dto.permissions);
  }

  @Post('admin/staff')
  @Roles(UserRole.SUPER_ADMIN)
  createStaff(@Body() dto: CreateStaffDto) {
    return this.admin.createStaff(dto);
  }

  @Patch('admin/staff/:id/status')
  @Roles(UserRole.SUPER_ADMIN)
  setStaffStatus(@Param('id') id: string, @Body() dto: PatchUserStatusDto) {
    return this.admin.setStaffStatus(id, dto.status);
  }

  @Permissions('payments.view')
  @Get('admin/payments')
  @Roles(...PANEL_ROLES)
  payments(@Query() query: AdminPaymentsQuery) {
    return this.admin.listPayments(query.page, query.limit, query.status);
  }

  @Permissions('payments.confirm')
  @Patch('admin/payments/:id/confirm')
  @Roles(...PANEL_ROLES)
  confirmPayment(@CurrentUser('id') adminId: string, @Param('id') id: string) {
    return this.admin.confirmPayment(adminId, id);
  }

  @Permissions('payouts.view')
  @Get('admin/payouts')
  @Roles(...PANEL_ROLES)
  payouts(@Query() query: AdminPayoutsQuery) {
    return this.admin.listPayouts(query.page, query.limit, query.status);
  }

  @Permissions('payouts.process')
  @Patch('admin/payouts/:id')
  @Roles(...PANEL_ROLES)
  processPayout(@Param('id') id: string, @Body() dto: ProcessPayoutBodyDto) {
    return this.admin.processPayout(id, Boolean(dto.approve));
  }

  @Permissions('bookings.view')
  @Get('admin/bookings')
  @Roles(...PANEL_ROLES)
  bookings(@Query() query: AdminBookingsQuery) {
    return this.admin.listBookings(query.page, query.limit, query.bucket, query.category, query.listingId);
  }

  @Permissions('bookings.update_status')
  @Patch('admin/bookings/:id/status')
  @Roles(...PANEL_ROLES)
  setBookingStatus(
    @CurrentUser('id') adminId: string,
    @CurrentUser('role') role: UserRole,
    @Param('id') id: string,
    @Body() dto: PatchBookingStatusDto,
  ) {
    return this.admin.setBookingStatus(adminId, id, dto.status, dto.note, role);
  }

  @Permissions('listings.view')
  @Get('admin/listings')
  @Roles(...PANEL_ROLES)
  listings(@Query() query: AdminListingsQuery) {
    return this.admin.listListings(query.status, query.category, query.owner);
  }

  @Permissions('listings.approve')
  @Patch('admin/listings/:id/accept')
  @Roles(...PANEL_ROLES)
  acceptListing(@CurrentUser('id') adminId: string, @Param('id') id: string) {
    return this.admin.acceptListing(id, adminId);
  }

  @Permissions('listings.reject')
  @Patch('admin/listings/:id/reject')
  @Roles(...PANEL_ROLES)
  rejectListing(@CurrentUser('id') adminId: string, @Param('id') id: string) {
    return this.admin.rejectListing(id, adminId);
  }

  @Permissions('support.view')
  @Get('admin/support')
  @Roles(...PANEL_ROLES)
  support(@Query() query: AdminSupportQuery) {
    return this.admin.listTickets(query.page, query.limit, query.status, query.bucket);
  }

  @Permissions('support.view')
  @Get('admin/support/:id')
  @Roles(...PANEL_ROLES)
  supportOne(@Param('id') id: string) {
    return this.admin.getTicket(id);
  }

  @Permissions('support.reply')
  @Post('admin/support/:id/messages')
  @Roles(...PANEL_ROLES)
  replySupport(
    @CurrentUser('id') adminId: string,
    @Param('id') id: string,
    @Body() dto: SupportMessageDto,
  ) {
    return this.admin.addAdminMessage(adminId, id, dto.body);
  }

  @Permissions('support.update')
  @Patch('admin/support/:id')
  @Roles(...PANEL_ROLES)
  updateSupport(@Param('id') id: string, @Body() dto: PatchSupportDto) {
    return this.admin.updateTicket(id, dto);
  }
}
