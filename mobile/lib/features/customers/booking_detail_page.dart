import 'package:flutter/material.dart';
import '../../data/api.dart';
import '../../data/booking.dart';
import '../../theme/app_colors.dart';

class BookingDetailPage extends StatefulWidget {
  const BookingDetailPage({super.key, required this.id, this.initial});

  final String id;
  final BookingSummary? initial;

  @override
  State<BookingDetailPage> createState() => _BookingDetailPageState();
}

class _BookingDetailPageState extends State<BookingDetailPage> {
  BookingSummary? _booking;
  bool _loading = true;
  bool _busy = false;
  String _error = '';
  int _rating = 5;
  final _commentController = TextEditingController();
  bool _reviewSubmitted = false;
  String _reviewMessage = '';

  @override
  void dispose() {
    _commentController.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _booking = widget.initial;
    _load();
  }

  Future<void> _load() async {
    try {
      final booking = await fetchBooking(widget.id);
      if (!mounted) return;
      setState(() {
        _booking = booking;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loading = false);
    }
  }

  Future<void> _cancel() async {
    final booking = _booking;
    if (booking == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel booking'),
        content: const Text('Are you sure you want to cancel this booking?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Yes, cancel', style: TextStyle(color: Color(0xFFB91C1C))),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final updated = await cancelBooking(booking.id);
      BookingsRefresh.bump();
      if (!mounted) return;
      setState(() {
        _booking = updated;
        _busy = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.toString().replaceFirst('Exception: ', '');
        _busy = false;
      });
    }
  }

  Future<void> _submitReview() async {
    final booking = _booking;
    if (booking == null) return;
    final comment = _commentController.text.trim();
    if (comment.length < 3) {
      setState(() => _reviewMessage = 'Please write at least 3 characters.');
      return;
    }
    setState(() {
      _busy = true;
      _reviewMessage = '';
    });
    try {
      await submitBookingReview(booking.id, _rating, comment);
      if (!mounted) return;
      setState(() {
        _reviewSubmitted = true;
        _reviewMessage = 'Thank you! Your review was submitted.';
        _busy = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _reviewMessage = err.toString().replaceFirst('Exception: ', '');
        _busy = false;
      });
    }
  }

  bool _canCancel(String status) {
    return status == 'AWAITING_PAYMENT' ||
        status == 'PENDING' ||
        status == 'CONFIRMED' ||
        status == 'ASSIGNED' ||
        status == 'IN_PROGRESS';
  }

  @override
  Widget build(BuildContext context) {
    final booking = _booking;
    return Scaffold(
      appBar: AppBar(title: const Text('Booking')),
      body: _loading && booking == null
          ? const Center(child: CircularProgressIndicator())
          : booking == null
              ? const Center(child: Text('Booking not found.'))
              : ListView(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
                  children: [
                    Text(booking.title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 6),
                    Text(booking.bookingNumber, style: const TextStyle(color: AppColors.textMuted)),
                    const SizedBox(height: 12),
                    Text(booking.status.replaceAll('_', ' '), style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.primary)),
                    const SizedBox(height: 16),
                    _row('Amount', booking.total.startsWith('₹') ? booking.total : inr(num.tryParse(booking.total) ?? 0)),
                    _row('Type', booking.type.replaceAll('_', ' ')),
                    if (booking.address.isNotEmpty) _row('Address', booking.address),
                    if ((booking.scheduledAt ?? '').isNotEmpty) _row('When', formatSlotLabel(booking.scheduledAt!)),
                    if (booking.showCompletionCode) ...[
                      const SizedBox(height: 8),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF3FAF7),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: const Color(0xFFD7EFE6)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('COMPLETION CODE', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1.2, color: Color(0xFF0F766E))),
                            const SizedBox(height: 6),
                            Text(booking.completionOtp!, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, letterSpacing: 8)),
                            const SizedBox(height: 6),
                            const Text('Tell this to the vendor when the work is finished.', style: TextStyle(color: Color(0xFF5B6E68), height: 1.35)),
                          ],
                        ),
                      ),
                    ],
                    if (_error.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Text(_error, style: const TextStyle(color: Color(0xFFB91C1C), fontWeight: FontWeight.w600)),
                    ],
                    if (_canCancel(booking.status)) ...[
                      const SizedBox(height: 16),
                      OutlinedButton(
                        onPressed: _busy ? null : _cancel,
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xFFB91C1C),
                          side: const BorderSide(color: Color(0xFFFECACA)),
                          minimumSize: const Size.fromHeight(48),
                          shape: const StadiumBorder(),
                        ),
                        child: Text(_busy ? 'Cancelling...' : 'Cancel booking'),
                      ),
                    ],
                    if (booking.status == 'COMPLETED') ...[
                      const SizedBox(height: 20),
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: AppColors.border),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('Rate & Review Service', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                            if (!_reviewSubmitted) ...[
                              const SizedBox(height: 8),
                              Row(
                                children: List.generate(5, (i) {
                                  return IconButton(
                                    onPressed: () => setState(() => _rating = i + 1),
                                    icon: Icon(
                                      i < _rating ? Icons.star : Icons.star_border,
                                      color: Colors.amber,
                                      size: 32,
                                    ),
                                  );
                                }),
                              ),
                              TextField(
                                controller: _commentController,
                                maxLines: 3,
                                decoration: const InputDecoration(
                                  hintText: 'Share your experience with this service...',
                                  border: OutlineInputBorder(),
                                ),
                              ),
                              const SizedBox(height: 12),
                              FilledButton(
                                onPressed: _busy ? null : _submitReview,
                                style: FilledButton.styleFrom(
                                  backgroundColor: AppColors.primary,
                                  minimumSize: const Size.fromHeight(46),
                                  shape: const StadiumBorder(),
                                ),
                                child: Text(_busy ? 'Submitting...' : 'Submit Review'),
                              ),
                            ],
                            if (_reviewMessage.isNotEmpty) ...[
                              const SizedBox(height: 8),
                              Text(_reviewMessage, style: const TextStyle(color: AppColors.textMuted)),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 90, child: Text(label, style: const TextStyle(color: AppColors.textMuted))),
          Expanded(child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600))),
        ],
      ),
    );
  }
}
